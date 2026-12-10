import { describe, expect, it } from "vitest";
import { parseAiReview } from "./bedrock";

const valid = {
  isRealSoftware: true, descriptionHonest: true, scam: false, copiedProduct: false,
  adultOrIllegal: false, redFlags: ["a"], isAiTool: false, statesIncludedCredits: false, summary: "fine",
};

describe("parseAiReview", () => {
  it("parses clean JSON", () => {
    const r = parseAiReview(JSON.stringify(valid));
    expect(r.ok).toBe(true);
  });

  it("finds JSON inside extra text", () => {
    expect(parseAiReview(`Here you go:\n${JSON.stringify(valid)}\nThanks`).ok).toBe(true);
  });

  it("rejects text without JSON", () => {
    expect(parseAiReview("I cannot help").ok).toBe(false);
  });

  it("rejects a missing or wrongly typed field", () => {
    expect(parseAiReview(JSON.stringify({ ...valid, scam: "no" })).ok).toBe(false);
    const { isRealSoftware: _omit, ...rest } = valid;
    expect(parseAiReview(JSON.stringify(rest)).ok).toBe(false);
  });

  it("limits red flags to 5", () => {
    const r = parseAiReview(JSON.stringify({ ...valid, redFlags: ["1", "2", "3", "4", "5", "6", 7] }));
    expect(r.ok && r.redFlags).toHaveLength(5);
  });
});
