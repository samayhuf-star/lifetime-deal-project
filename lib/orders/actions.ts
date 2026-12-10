import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getPaymentProvider } from "@/lib/payments";
import type { ChargebackOpened } from "@/lib/payments";
import { reverseVendorMoney } from "@/lib/orders/reverse";

/**
 * Admin approves a refund: refunds the buyer through the payment provider, marks the order
 * REFUNDED, and takes the vendor's money back (see reverseVendorMoney).
 * `extraFeeCents` is an optional refund fee the admin wants taken from the vendor's held money.
 * The provider call is idempotent, so if the database step fails you can safely press the button again.
 */
export async function approveRefund(adminId: string, orderId: string, extraFeeCents: number): Promise<string> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { deal: { select: { vendorId: true, title: true } }, buyer: { select: { email: true } } },
  });
  if (!order) throw new Error("Order not found.");
  if (order.status !== "PAID") throw new Error(`This order is already ${order.status}.`);
  if (!order.stripePaymentId) throw new Error("This order has no payment id.");
  if (!Number.isInteger(extraFeeCents) || extraFeeCents < 0) throw new Error("Fee must be 0 or more.");

  await getPaymentProvider().refund(order.stripePaymentId, `refund_${order.id}`);

  const summary = await db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({ where: { id: order.id, status: "PAID" }, data: { status: "REFUNDED" } });
    if (moved.count !== 1) throw new Error("Order status changed while refunding.");
    const result = await reverseVendorMoney(tx, { id: order.id, vendorId: order.deal.vendorId }, { label: "Refund", feeCents: extraFeeCents });
    await tx.auditLog.create({
      data: { actorId: adminId, action: "REFUND_APPROVED", entity: "Order", entityId: order.id, data: result },
    });
    return result;
  });

  try {
    await sendEmail(order.buyer.email, `Refund for ${order.deal.title}`, `Your refund for ${order.deal.title} has been approved. It can take a few days to appear on your card.`);
  } catch (err) {
    console.error("Refund email failed", err);
  }
  return summary.uncoveredCents > 0
    ? `Refunded. Warning: $${(summary.uncoveredCents / 100).toFixed(2)} could not be recovered from the vendor's held money.`
    : "Refund sent and vendor payouts reduced.";
}

/**
 * Called by the payment webhook when a buyer disputes a payment (chargeback).
 * Marks the order CHARGEBACK and does the same vendor deduction as a refund, plus the
 * dispute fee. Does nothing if the order is unknown or not PAID, so repeats are safe.
 */
export async function handleChargeback(event: ChargebackOpened): Promise<void> {
  const order = await db.order.findUnique({
    where: { stripePaymentId: event.paymentId },
    include: { deal: { select: { vendorId: true } } },
  });
  if (!order || order.status !== "PAID") return;

  await db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({ where: { id: order.id, status: "PAID" }, data: { status: "CHARGEBACK" } });
    if (moved.count !== 1) return;
    const result = await reverseVendorMoney(tx, { id: order.id, vendorId: order.deal.vendorId }, { label: "Chargeback", feeCents: event.feeCents ?? 0 });
    await tx.auditLog.create({
      data: {
        actorId: "system", action: "CHARGEBACK_RECEIVED", entity: "Order", entityId: order.id,
        data: { ...result, feeKnown: event.feeCents !== null },
      },
    });
  });
}
