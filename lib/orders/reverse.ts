import type { Prisma } from "@prisma/client";

/** Dollars (number / Prisma Decimal) to whole cents. */
export const toCents = (amount: unknown) => Math.round(Number(amount) * 100);

export type HeldRow = { id: string; amountCents: number };

/**
 * Decides how to take `needCents` out of held payout rows (pass them in the order they
 * should be used, oldest due date first). Rows used up completely go in `full`.
 * The last row may be used only in part (`partial`). If the rows are not enough,
 * the rest is reported as `uncoveredCents`. Pure function.
 */
export function allocateDeduction(rows: HeldRow[], needCents: number) {
  const full: string[] = [];
  let partial: { id: string; takeCents: number } | null = null;
  let remaining = needCents;
  for (const row of rows) {
    if (remaining <= 0) break;
    if (row.amountCents <= remaining) {
      full.push(row.id);
      remaining -= row.amountCents;
    } else {
      partial = { id: row.id, takeCents: remaining };
      remaining = 0;
    }
  }
  return { full, partial, uncoveredCents: remaining };
}

/**
 * Takes the vendor's money back for an order that was refunded or charged back.
 * Must run inside a transaction. It:
 *  1. marks the order's own HELD payouts as DEDUCTED (they will never be released),
 *  2. if some of the order's payouts were already RELEASED, plus any fee (chargeback / refund fee),
 *     takes that amount from the vendor's OTHER held money (oldest due date first), as DEDUCTED rows,
 *  3. reports anything it could not recover (`uncoveredCents`) so an admin can follow up.
 */
export async function reverseVendorMoney(
  tx: Prisma.TransactionClient,
  order: { id: string; vendorId: string },
  opts: { label: "Refund" | "Chargeback"; feeCents: number }
) {
  // Lock the vendor's held rows so a payout run cannot release them while we work.
  const held = await tx.$queryRaw<{ id: string; amount: unknown; orderId: string; dueDate: Date }[]>`
    SELECT "id", "amount", "orderId", "dueDate" FROM "Payout"
    WHERE "vendorId" = ${order.vendorId} AND "status" = 'HELD'
    ORDER BY "dueDate" ASC, "id" ASC FOR UPDATE`;
  const own = held.filter((r) => r.orderId === order.id);
  const others = held.filter((r) => r.orderId !== order.id);
  const reason = `${opts.label} of order ${order.id}`;

  if (own.length > 0) {
    await tx.payout.updateMany({
      where: { id: { in: own.map((r) => r.id) } },
      data: { status: "DEDUCTED", reason },
    });
  }

  const released = await tx.payout.aggregate({ where: { orderId: order.id, status: "RELEASED" }, _sum: { amount: true } });
  const releasedCents = toCents(released._sum.amount ?? 0);
  const need = releasedCents + opts.feeCents;

  const plan = allocateDeduction(others.map((r) => ({ id: r.id, amountCents: toCents(r.amount) })), need);
  const recoverReason = `${reason} (recovered from other held money)`;
  if (plan.full.length > 0) {
    await tx.payout.updateMany({ where: { id: { in: plan.full } }, data: { status: "DEDUCTED", reason: recoverReason } });
  }
  if (plan.partial) {
    const row = others.find((r) => r.id === plan.partial!.id)!;
    await tx.payout.update({
      where: { id: row.id },
      data: { amount: (toCents(row.amount) - plan.partial.takeCents) / 100 },
    });
    await tx.payout.create({
      data: {
        vendorId: order.vendorId, orderId: order.id, amount: plan.partial.takeCents / 100,
        dueDate: row.dueDate, status: "DEDUCTED", reason: recoverReason,
      },
    });
  }

  // The affiliate no longer earns anything on this order.
  await tx.affiliateEarning.updateMany({ where: { orderId: order.id }, data: { status: "CANCELLED" } });

  return {
    ownHeldCancelledCents: own.reduce((s, r) => s + toCents(r.amount), 0),
    releasedClawbackCents: releasedCents,
    feeCents: opts.feeCents,
    recoveredFromOtherHeldCents: need - plan.uncoveredCents,
    uncoveredCents: plan.uncoveredCents,
  };
}
