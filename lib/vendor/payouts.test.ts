import { describe, expect, it } from "vitest";
import { summarizePayouts } from "./payouts";

describe("summarizePayouts", () => {
  it("adds each status separately and the total equals the sum of all rows", () => {
    const t = summarizePayouts([
      { status: "RELEASED", amountCents: 350 },
      { status: "HELD", amountCents: 350 },
      { status: "HELD", amountCents: 349 },
      { status: "DEDUCTED", amountCents: 100 },
      { status: "FORFEITED", amountCents: 200 },
    ]);
    expect(t).toEqual({ total: 1349, held: 699, released: 350, deducted: 100, forfeited: 200 });
    expect(t.held + t.released + t.deducted + t.forfeited).toBe(t.total);
  });

  it("is all zeros with no rows", () => {
    expect(summarizePayouts([])).toEqual({ total: 0, held: 0, released: 0, deducted: 0, forfeited: 0 });
  });
});
