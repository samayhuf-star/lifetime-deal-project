// Pure money functions (no database, no network). All amounts are whole CENTS
// so there are no floating-point rounding surprises.
// Relative import on purpose, so the unit tests run without extra path setup.
import { BUSINESS } from "../../config/business";

/** Rounds to whole cents. The tiny epsilon stops float noise like 3.4999999 -> 3. */
const roundCents = (x: number) => Math.round(x + 1e-9);

export type SplitInput = {
  listPriceCents: number; // list price x quantity (BEFORE any coupon)
  amountPaidCents: number; // what the buyer really paid (AFTER coupon)
  cardFeeCents: number; // payment processor fee
  hasAffiliate: boolean;
};

export type SplitResult = {
  vendorCents: number;
  affiliateCents: number;
  marketplaceCents: number; // can be low or negative on coupon sales
};

/**
 * Splits one sale.
 * - vendor = list price x VENDOR_SHARE (always on the FULL list price, even with a coupon)
 * - affiliate = list price x AFFILIATE_SHARE (only if referred)
 * - marketplace = amount paid - vendor - affiliate - card fees
 * Coupons and card fees therefore come out of the marketplace's part, never the vendor's.
 */
export function splitSale(input: SplitInput): SplitResult {
  for (const n of [input.listPriceCents, input.amountPaidCents, input.cardFeeCents]) {
    if (!Number.isInteger(n) || n < 0) throw new Error("splitSale: amounts must be whole cents >= 0");
  }
  const vendorCents = roundCents(input.listPriceCents * BUSINESS.VENDOR_SHARE);
  const affiliateCents = input.hasAffiliate ? roundCents(input.listPriceCents * BUSINESS.AFFILIATE_SHARE) : 0;
  const marketplaceCents = input.amountPaidCents - vendorCents - affiliateCents - input.cardFeeCents;
  return { vendorCents, affiliateCents, marketplaceCents };
}

/**
 * Splits a credit top-up. The marketplace keeps CREDIT_TOPUP_COMMISSION of the price,
 * the vendor gets the rest (so 30% / 70%). Top-ups have no coupons and no affiliate.
 * Card fees come out of the marketplace's part only.
 */
export function splitTopup(input: { amountPaidCents: number; cardFeeCents: number }) {
  if (!Number.isInteger(input.amountPaidCents) || input.amountPaidCents < 0 || !Number.isInteger(input.cardFeeCents) || input.cardFeeCents < 0) {
    throw new Error("splitTopup: amounts must be whole cents >= 0");
  }
  const commissionCents = roundCents(input.amountPaidCents * BUSINESS.CREDIT_TOPUP_COMMISSION);
  const vendorCents = input.amountPaidCents - commissionCents;
  return { vendorCents, marketplaceCents: commissionCents - input.cardFeeCents };
}

/**
 * Cuts the vendor's money into instalments using BUSINESS.PAYOUT_SCHEDULE.
 * Each instalment is due `afterDays` after the sale. The LAST one takes the leftover
 * cents so the instalments always add up to exactly vendorCents.
 */
export function buildPayoutSchedule(vendorCents: number, saleDate: Date) {
  const schedule = BUSINESS.PAYOUT_SCHEDULE;
  if (schedule.reduce((sum, s) => sum + s.percent, 0) !== 100) {
    throw new Error("PAYOUT_SCHEDULE percents must add up to 100");
  }
  let remaining = vendorCents;
  return schedule.map((step, i) => {
    const isLast = i === schedule.length - 1;
    const amountCents = isLast ? remaining : roundCents((vendorCents * step.percent) / 100);
    remaining -= amountCents;
    return {
      amountCents,
      dueDate: new Date(saleDate.getTime() + step.afterDays * 24 * 60 * 60 * 1000),
    };
  });
}
