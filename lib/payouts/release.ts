import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { toCents } from "@/lib/orders/reverse";

const BATCH_SIZE = 500; // rows per run (the job runs daily; leftovers go next day)

export type ReleaseSummary = {
  dry: boolean;
  released: number;
  releasedCents: number;
  skippedNoAccount: number; // vendor has not set up a payout account yet
  failed: { payoutId: string; error: string }[];
};

/**
 * Releases every payout that is due: status HELD, dueDate in the past, vendor not blacklisted.
 * For each one: lock the row, send the transfer (idempotent, key = payout id), mark RELEASED.
 * Locking means a refund or blacklist happening at the same moment cannot be missed:
 * if their change commits first, the row is no longer HELD and is skipped.
 * Vendors without a payout account are skipped and stay HELD (picked up once they set one up).
 * A failed transfer leaves the row HELD and is retried on the next run.
 * With dry=true nothing is sent or changed.
 */
export async function releaseDuePayouts(opts: { dry: boolean; now?: Date }): Promise<ReleaseSummary> {
  const now = opts.now ?? new Date();
  const summary: ReleaseSummary = { dry: opts.dry, released: 0, releasedCents: 0, skippedNoAccount: 0, failed: [] };

  const due = await db.payout.findMany({
    where: { status: "HELD", dueDate: { lte: now }, vendor: { status: "ACTIVE" } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    take: BATCH_SIZE,
    include: { vendor: { select: { payoutAccountId: true } } },
  });

  for (const p of due) {
    const accountId = p.vendor.payoutAccountId;
    if (!accountId) {
      summary.skippedNoAccount++;
      continue;
    }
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
