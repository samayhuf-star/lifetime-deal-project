import { describe, expect, it } from "vitest";
import { buildPayoutSchedule, splitSale, splitTopup } from "./split";

describe("splitTopup", () => {
  it("vendor 70%, marketplace 30% minus card fee", () => {
    // 499 x 0.30 = 149.7 -> 150 for the marketplace, 349 for the vendor
    expect(splitTopup({ amountPaidCents: 499, cardFeeCents: 45 })).toEqual({ vendorCents: 349, marketplaceCents: 150 - 45 });
  });

  it("the vendor share never depends on the card fee", () => {
    expect(splitTopup({ amountPaidCents: 1000, cardFeeCents: 0 }).vendorCents).toBe(700);
    expect(splitTopup({ amountPaidCents: 1000, cardFeeCents: 300 }).vendorCents).toBe(700);
  });

  it("rejects bad amounts", () => {
    expect(() => splitTopup({ amountPaidCents: 4.99, cardFeeCents: 0 })).toThrow();
  });
});

describe("splitSale", () => {
  it("plain sale: vendor 70%, marketplace gets the rest minus card fee", () => {
    const r = splitSale({ listPriceCents: 1999, amountPaidCents: 1999, cardFeeCents: 88, hasAffiliate: false });
    expect(r).toEqual({ vendorCents: 1399, affiliateCents: 0, marketplaceCents: 1999 - 1399 - 88 });
  });

  it("affiliate gets 10% of the sale price, paid out of the marketplace share", () => {
    const r = splitSale({ listPriceCents: 1999, amountPaidCents: 1999, cardFeeCents: 88, hasAffiliate: true });
    expect(r.vendorCents).toBe(1399);
    expect(r.affiliateCents).toBe(200);
    expect(r.marketplaceCents).toBe(1999 - 1399 - 200 - 88);
  });

  it("coupon: vendor still gets 70% of the FULL list price; marketplace absorbs it", () => {
    const r = splitSale({ listPriceCents: 1999, amountPaidCents: 1000, cardFeeCents: independentFee(), hasAffiliate: false });
    expect(r.vendorCents).toBe(1399);
    expect(r.marketplaceCents).toBe(1000 - 1399 - independentFee());
    expect(r.marketplaceCents).toBeLessThan(0); // negative is allowed
  });

  it("quantity: works on list price x quantity", () => {
    const r = splitSale({ listPriceCents: 1999 * 3, amountPaidCents: 1999 * 3, cardFeeCents: 0, hasAffiliate: true });
    expect(r.vendorCents).toBe(4198); // 5997 x 0.70 = 4197.9
    expect(r.affiliateCents).toBe(600); // 5997 x 0.10 = 599.7
  });

  it("rejects non-integer or negative cents", () => {
    expect(() => splitSale({ listPriceCents: 19.99, amountPaidCents: 1, cardFeeCents: 0, hasAffiliate: false })).toThrow();
    expect(() => splitSale({ listPriceCents: 100, amountPaidCents: -1, cardFeeCents: 0, hasAffiliate: false })).toThrow();
  });
});

/** A fixed example card fee, in cents. */
function independentFee() {
  return 59;
}

describe("buildPayoutSchedule", () => {
  const sale = new Date("2026-01-01T00:00:00Z");

  it("makes 4 instalments that add up exactly to the vendor amount", () => {
    const rows = buildPayoutSchedule(1399, sale);
    expect(rows).toHaveLength(4);
    expect(rows.reduce((s, r) => s + r.amountCents, 0)).toBe(1399);
    expect(rows.map((r) => r.amountCents)).toEqual([350, 350, 350, 349]); // last takes the leftover cent
  });

  it("due dates are 30, 45, 60 and 180 days after the sale", () => {
    const days = buildPayoutSchedule(1000, sale).map((r) => (r.dueDate.getTime() - sale.getTime()) / 86400000);
    expect(days).toEqual([30, 45, 60, 180]);
  });
});
