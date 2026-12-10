import { describe, expect, it } from "vitest";
import { validateDealEdit } from "./validate";

describe("validateDealEdit", () => {
  it("accepts a title and features, trimming blanks", () => {
    const r = validateDealEdit({ title: "  New title ", features: "One\n\n  Two  \n" });
    expect(r).toEqual({ ok: true, data: { title: "New title", features: ["One", "Two"] } });
  });

  it("requires a title and at least one feature", () => {
    expect(validateDealEdit({ title: "", features: "A" }).ok).toBe(false);
    expect(validateDealEdit({ title: "T", features: "  \n " }).ok).toBe(false);
  });

  it("limits length and number of features", () => {
    expect(validateDealEdit({ title: "x".repeat(201), features: "A" }).ok).toBe(false);
    expect(validateDealEdit({ title: "T", features: "x".repeat(301) }).ok).toBe(false);
    expect(validateDealEdit({ title: "T", features: Array(31).fill("A").join("\n") }).ok).toBe(false);
  });

  it("rejects non-text input", () => {
    expect(validateDealEdit({ title: 5, features: null }).ok).toBe(false);
  });
});
