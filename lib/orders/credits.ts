import { Prisma } from "@prisma/client";
import { BUSINESS } from "@/config/business";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { buildPayoutSchedule, splitTopup } from "@/lib/money/split";
import type { PaymentSucceeded } from "@/lib/payments";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Called by the payment webhook after a credit top-up is paid (metadata.kind = "credit_topup").
 * Creates an Order (no license codes) so refunds, chargebacks and payouts work exactly like a normal sale,
 * plus the CreditTopup row, plus the 4 HELD vendor payouts using the top-up split (marketplace 30% / vendor 70%).
 * Safe to run twice for the same payment.
 */
export async function fulfillCreditTopup(event: PaymentSucceeded): Promise<void> {
  const m = event.metadata;
  const credits = Number(m.credits);
  if (!m.buyerId || !m.dealId || !Number.isInteger(credits) || credits < 1) {
    throw new Error(`Top-up payment ${event.paymentId} has invalid metadata`);
  }
  if (await db.order.findUnique({ where: { stripePaymentId: event.paymentId } })) return;

  const [deal, buyer] = await Promise.all([
    db.deal.findUnique({ where: { id: m.dealId } }),
    db.user.findUnique({ where: { id: m.buyerId } }),
  ]);
  if (!deal || !buyer) throw new Error(`Top-up payment ${event.paymentId}: deal or buyer not found`);

  const now = new Date();
  const split = splitTopup({ amountPaidCents: event.amountPaidCents, cardFeeCents: event.cardFeeCents ?? 0 });

  try {
    await db.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          buyerId: buyer.id, dealId: deal.id, quantity: 1, amountPaid: event.amountPaidCents / 100,
          stripePaymentId: event.paymentId, refundableUntil: new Date(now.getTime() + BUSINESS.BUYER_REFUND_DAYS * DAY),
        },
      });
      await tx.creditTopup.create({
        data: { buyerId: buyer.id, dealId: deal.id, amount: event.amountPaidCents / 100, credits, stripePaymentId: event.paymentId, orderId: order.id },
      });
      await tx.payout.createMany({
        data: buildPayoutSchedule(split.vendorCents, now).map((p) => ({
          vendorId: deal.vendorId, orderId: order.id, amount: p.amountCents / 100, dueDate: p.dueDate,
        })),
      });
      await tx.auditLog.create({
        data: {
          actorId: "system", action: "ORDER_CREATED", entity: "Order", entityId: order.id,
          data: { kind: "credit_topup", credits, ...split, cardFeeCents: event.cardFeeCents, cardFeeKnown: event.cardFeeCents !== null },
        },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return; // repeated webhook
    throw err;
  }

  try {
    await sendEmail(
      buyer.email,
      `Credit top-up: ${deal.title}`,
      `Thank you! You bought ${credits.toLocaleString()} extra credits for ${deal.title}.\nPaid: $${(event.amountPaidCents / 100).toFixed(2)}\n\n` +
        `The vendor has been notified and will add the credits to your account. You have ${BUSINESS.BUYER_REFUND_DAYS} days to ask for a refund from your account page.`
    );
  } catch (err) {
    console.error("Top-up receipt email failed", err);
  }
}
