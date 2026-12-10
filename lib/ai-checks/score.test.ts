import { describe, expect, it } from "vitest";
import { scoreApplication } from "./score";
import type { ScoreInput } from "./types";

/** A fully good application (with a working demo login). */
function good(): ScoreInput {
  return {
    domain: { host: "x.com", queried: "x.com", registeredAt: "2020-01-01", ageDays: 2000, status: "pass" },
    website: { reachable: true, statusCode: 200, finalUrl: "https://x.com", https: true, pricingPage: true, privacyPage: true, termsPage: true },
    demo: { given: true, url: "https://x.com/login", loads: true },
    ai: {
      ok: true, isRealSoftware: true, descriptionHonest: true, scam: false, copiedProduct: false,
      adultOrIllegal: false, redFlags: [], isAiTool: false, statesIncludedCredits: false, summary: "ok",
    },
    previousLaunches: 2,
  };
}

describe("scoreApplication", () => {
  it("a perfect application scores 100 and goes to MANUAL_REVIEW", () => {
    const r = scoreApplication(good());
    expect(r.score).toBe(100);
    expect(r.outcome).toBe("MANUAL_REVIEW");
    expect(r.hardFails).toEqual([]);
  });

  it("always asks a human to check 'sold elsewhere'", () => {
    expect(scoreApplication(good()).manualFlags.join(" ")).toMatch(/AppSumo/);
  });

  it("a young domain is a hard fail even when the score is high", () => {
    const i = good();
    i.domain = { host: "x.com", queried: "x.com", registeredAt: "2026-01-01", ageDays: 10, status: "fail" };
    const r = scoreApplication(i);
    expect(r.score).toBeGreaterThanOrEqual(70);
    expect(r.outcome).toBe("ON_HOLD");
    expect(r.hardFails).toHaveLength(1);
  });

  it("an AI scam finding is a hard fail", () => {
    const i = good();
    if (i.ai.ok) i.ai.scam = true;
    expect(scoreApplication(i).outcome).toBe("ON_HOLD");
  });

  it("an unknown domain age is not a fail but earns no points and is flagged", () => {
    const i = good();
    i.domain = { host: "x.ly", queried: null, registeredAt: null, ageDays: null, status: "unknown" };
    const r = scoreApplication(i);
    expect(r.score).toBe(75);
    expect(r.outcome).toBe("MANUAL_REVIEW");
    expect(r.manualFlags.join(" ")).toMatch(/Domain age/);
  });

  it("score below the pass mark goes ON_HOLD", () => {
    const i = good();
    i.website = { reachable: false, statusCode: null, finalUrl: null, https: false, pricingPage: false, privacyPage: false, termsPage: false };
    i.previousLaunches = 0;
    const r = scoreApplication(i);
    expect(r.score).toBeLessThan(70);
    expect(r.outcome).toBe("ON_HOLD");
  });

  it("previous launches add points", () => {
    const a = good();
    a.previousLaunches = 0;
    expect(scoreApplication(good()).score - scoreApplication(a).score).toBe(10);
  });

  it("an AI tool that states no credits loses the credits points and is flagged", () => {
    const i = good();
    if (i.ai.ok) { i.ai.isAiTool = true; i.ai.statesIncludedCredits = false; }
    const r = scoreApplication(i);
    expect(r.score).toBe(95);
    expect(r.manualFlags.join(" ")).toMatch(/credits/);
  });

  it("works when Bedrock is unavailable (flags it, no crash)", () => {
    const i = good();
    i.ai = { ok: false, error: "no model configured" };
    const r = scoreApplication(i);
    expect(r.score).toBe(100 - 12 - 9 - 9 - 5);
    expect(r.manualFlags.join(" ")).toMatch(/not available/);
  });

  it("no demo login given: no points, no flag", () => {
    const i = good();
    i.demo = { given: false, url: null, loads: false };
    const r = scoreApplication(i);
    expect(r.score).toBe(95);
    expect(r.manualFlags.join(" ")).not.toMatch(/Demo login/);
  });
});
