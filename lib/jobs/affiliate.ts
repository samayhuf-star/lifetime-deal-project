import { db } from "@/lib/db";

/**
 * Affiliate earnings become PAYABLE once the buyer's refund window is over and the order
 * is still PAID. (Refunded or charged-back orders are already CANCELLED by the refund logic.)
 * Returns how many earnings changed. With dry=true it only counts them.
 */
export async function markAffiliateEarningsPayable(opts: { dry: boolean; now?: Date }): Promise<number> {
  const where = { status: "PENDING", order: { status: "PAID" as const, refundableUntil: { lte: opts.now ?? new Date() } } };
  if (opts.dry) return db.affiliateEarning.count({ where });
  return (await db.affiliateEarning.updateMany({ where, data: { status: "PAYABLE" } })).count;
}
