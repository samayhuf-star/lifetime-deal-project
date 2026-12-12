import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { toCents } from "@/lib/orders/reverse";
import { BUSINESS } from "@/config/business";

export type ReleaseSummary = {
  dry: boolean;
  released: number;
  releasedCents: number;
  skippedNoAccount: number; // vendor has not set up a payout account yet
  failed: { payoutId: string; error: string }[];
  more: boolean; // true if due payouts may be left (batch limit or time budget reached): call again
};

/**
 * Releases every payout that is due: status HELD, dueDate in the past, vendor not blacklisted.
 * For each one: lock the row, send the transfer (idempotent, key = payout id), mark RELEASED.
 * Locking means a refund or blacklist happening at the same moment cannot be missed:
 * if their change commits first, the row is no longer HELD and is skipped.
 * Vendors without a payout account are skipped and stay HELD (picked up once they set one up).
 * A failed transfer leaves the row HELD and is retried on the next run.
 * With dry=true nothing is sent or changed.
 * Safe to call again and again: a released payout is no longer HELD, and the transfer key is the payout id.
 * `limit` caps the rows per call (default PAYOUTS_PER_SCRIPT_RUN). `deadline` (a Date.now() value)
 * stops the loop from starting new payouts after that moment. Either one sets `more` when work may remain.
 */
export async function releaseDuePayouts(opts: { dry: boolean; now?: Date; limit?: number; deadline?: number }): Promise<ReleaseSummary> {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? BUSINESS.JOBS.PAYOUTS_PER_SCRIPT_RUN;
  const summary: ReleaseSummary = { dry: opts.dry, released: 0, releasedCents: 0, skippedNoAccount: 0, failed: [], more: false };
  const dueWhere = { status: "HELD" as const, dueDate: { lte: now }, vendor: { status: "ACTIVE" as const } };

  // Vendors without a payout account stay HELD. They are only counted, not fetched, so they
  // can never fill the batch and block the payouts behind them.
  summary.skippedNoAccount = await db.payout.count({ where: { ...dueWhere, vendor: { ...dueWhere.vendor, payoutAccountId: null } } });

  const due = await db.payout.findMany({
    where: { ...dueWhere, vendor: { ...dueWhere.vendor, payoutAccountId: { not: null } } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    take: limit,
    include: { vendor: { select: { payoutAccountId: true } } },
  });
  if (due.length === limit) summary.more = true;

  for (const p of due) {
    if (opts.deadline !== undefined && Date.now() > opts.deadline) {
      summary.more = true;
      break;
    }
    const accountId = p.vendor.payoutAccountId;
    if (!accountId) continue; // cannot happen (filtered above), keeps the type honest
    const cents = toCents(p.amount);
    if (opts.dry) {
      summary.released++;
      summary.releasedCents += cents;
      continue;
    }

    try {
      const done = await db.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "Payout" WHERE "id" = ${p.id} AND "status" = 'HELD' FOR UPDATE`;
          if (locked.length === 0) return false; // changed by someone else: skip
          await getPaymentProvider().transfer({
            accountId,
            amountCents: cents,
            idempotencyKey: `payout_${p.id}`,
            metadata: { payoutId: p.id, orderId: p.orderId, vendorId: p.vendorId },
          });
          await tx.payout.update({ where: { id: p.id }, data: { status: "RELEASED", reason: "Transferred to your payout account" } });
          return true;
        },
        { timeout: 30_000 }
      );
      if (done) {
        summary.released++;
        summary.releasedCents += cents;
      }
    } catch (err) {
      summary.failed.push({ payoutId: p.id, error: (err as Error).message });
    }
  }
  return summary;
}
