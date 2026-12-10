import { describe, expect, it } from "vitest";
import { allocateDeduction } from "./reverse";

const rows = [
  { id: "a", amountCents: 350 },
  { id: "b", amountCents: 350 },
  { id: "c", amountCents: 349 },
];

describe("allocateDeduction", () => {
  it("takes nothing when nothing is needed", () => {
    expect(allocateDeduction(rows, 0)).toEqual({ full: [], partial: null, uncoveredCents: 0 });
  });

  it("uses a whole row when the need matches exactly", () => {
    expect(allocateDeduction(rows, 350)).toEqual({ full: ["a"], partial: null, uncoveredCents: 0 });
  });

  it("uses whole rows and then part of the next one", () => {
    expect(allocateDeduction(rows, 500)).toEqual({ full: ["a"], partial: { id: "b", takeCents: 150 }, uncoveredCents: 0 });
  });

  it("reports what could not be covered when held money is not enough", () => {
    expect(allocateDeduction(rows, 2000)).toEqual({ full: ["a", "b", "c"], partial: null, uncoveredCents: 2000 - 1049 });
  });

  it("works with no held rows", () => {
    expect(allocateDeduction([], 100)).toEqual({ full: [], partial: null, uncoveredCents: 100 });
  });
});
