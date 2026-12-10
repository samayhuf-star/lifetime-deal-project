import { Prisma } from "@prisma/client";
import { BUSINESS } from "@/config/business";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { buildPayoutSchedule, splitSale } from "@/lib/money/split";
import type { PaymentSucceeded } from "@/lib/payments";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Called by the payment webhook after a successful payment. In ONE database
 * transaction it creates the Order, assigns license codes, creates the 4 HELD
 * payout rows and the affiliate earning. Safe to call twice for the same payment
 * (the second call does nothing), because Stripe may repeat webhooks.
 */
export async function fulfillPaidOrder(event: PaymentSucceeded): Promise<void> {
  const m = event.metadata;
  const quantity = Number(m.quantity);
  const listPriceCents = Number(m.listPriceCents);
  if (!m.buyerId || !m.dealId || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(listPriceCents)) {
    throw new Error(`Payment ${event.paymentId} has invalid metadata`);
  }

  // Already processed? Then stop.
  if (await db.order.findUnique({ where: { stripePaymentId: event.paymentId } })) return;

  const deal = await db.deal.findUnique({ where: { id: m.dealId } });
  const buyer = await db.user.findUnique({ where: { id: m.buyerId } });
  if (!deal || !buyer) throw new Error(`Payment ${event.paymentId}: deal or buyer not found`);

  const now = new Date();
  const affiliateUserId = m.affiliateUserId || null;
  const split = splitSale({
    listPriceCents,
    amountPaidCents: event.amountPaidCents,
    cardFeeCents: event.cardFeeCents ?? 0,
    hasAffiliate: !!affiliateUserId,
  });

  let result;
  try {
    result = await db.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          buyerId: buyer.id,
          dealId: deal.id,
          quantity,
          amountPaid: event.amountPaidCents / 100,
          couponId: m.couponId || null,
          affiliateUserId,
          stripePaymentId: event.paymentId,
          refundableUntil: new Date(now.getTime() + BUSINESS.BUYER_REFUND_DAYS * DAY),
        },
      });

      // Lock free codes so two simultaneous orders never get the same code.
      const free = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "LicenseCode"
        WHERE "dealId" = ${deal.id} AND "assignedToOrderId" IS NULL
        LIMIT ${quantity} FOR UPDATE SKIP LOCKED`;
      await tx.licenseCode.updateMany({
        where: { id: { in: free.map((c) => c.id) } },
        data: { assignedToOrderId: order.id },
      });
      const codes = await tx.licenseCode.findMany({ where: { assignedToOrderId: order.id } });

      // 4 HELD payout rows for the vendor.
      await tx.payout.createMany({
        data: buildPayoutSchedule(split.vendorCents, now).map((p) => ({
          vendorId: deal.vendorId,
          orderId: order.id,
          amount: p.amountCents / 100,
          dueDate: p.dueDate,
        })),
      });

      if (affiliateUserId && split.affiliateCents > 0) {
        await tx.affiliateEarning.create({
          data: { affiliateUserId, orderId: order.id, amount: split.affiliateCents / 100 },
        });
      }

      // Record the full money split (the schema has no marketplace-revenue column).
      await tx.auditLog.create({
        data: {
          actorId: "system",
          action: "ORDER_CREATED",
          entity: "Order",
          entityId: order.id,
          data: {
            ...split,
            cardFeeCents: event.cardFeeCents,
            cardFeeKnown: event.cardFeeCents !== null,
            codesMissing: quantity - codes.length, // > 0 means stock ran out: admin must fix
          },
        },
      });
      return { order, codes };
    });
  } catch (err) {
    // Two webhook calls at once: the second hits the unique payment id. That is fine.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return;
    throw err;
  }

  // Receipt email. A mail failure must not make the webhook fail (the order is already saved).
  try {
    const missing = quantity - result.codes.length;
    await sendEmail(
      buyer.email,
      `Your purchase: ${deal.title}`,
      `Thank you for your order!\n\n${deal.title} × ${quantity}\nPaid: $${(event.amountPaidCents / 100).toFixed(2)}\n\n` +
        `Your license code(s):\n${result.codes.map((c) => c.code).join("\n")}\n\n` +
        (missing > 0 ? `We are still preparing ${missing} more code(s) and will email them to you soon.\n\n` : "") +
        `You have ${BUSINESS.BUYER_REFUND_DAYS} days to ask for a refund from your account page.`
    );
  } catch (err) {
    console.error("Receipt email failed for order", result.order.id, err);
  }
}
