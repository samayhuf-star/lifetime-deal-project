import { describe, expect, it } from "vitest";
import { validateApplication } from "./validate";

const base = {
  productName: "MailPilot", productUrl: "https://mailpilot.io", category: "Email",
  description: "An email tool.", pricing: "$29/mo", codesOrIntegration: "We send codes.",
};
const vendor = { companyName: "Acme", website: "https://acme.io", country: "US", previousLaunchesCount: 1 };

describe("validateApplication", () => {
  it("accepts a valid software application (with company details)", () => {
    const r = validateApplication({ ...base, ...vendor }, true);
    expect(r.ok).toBe(true);
  });

  it("does not ask for company details when the vendor already exists", () => {
    expect(validateApplication(base, false).ok).toBe(true);
  });

  it("requires company details for a new vendor", () => {
    const r = validateApplication(base, true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toContain("companyName");
  });

  it("rejects missing fields and bad URLs", () => {
    const r = validateApplication({ ...base, productName: "", productUrl: "not a url" }, false);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["productName", "productUrl"]);
  });

  it("mobile app needs a store link", () => {
    const r = validateApplication({ ...base, isMobileApp: true, appSalesCount: 10 }, false);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.appStoreUrl).toBeDefined();
  });

  it("mobile app needs at least 5 sales", () => {
    const r = validateApplication(
      { ...base, isMobileApp: true, appStoreUrl: "https://apps.apple.com/app/id1", appSalesCount: 4 }, false);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.appSalesCount).toBeDefined();
  });

  it("accepts a mobile app with a store link and 5 sales", () => {
    const r = validateApplication(
      { ...base, isMobileApp: true, playStoreUrl: "https://play.google.com/store/apps/details?id=x", appSalesCount: 5 }, false);
    expect(r.ok).toBe(true);
  });

  it("rejects a store link on the wrong site", () => {
    const r = validateApplication(
      { ...base, isMobileApp: true, appStoreUrl: "https://evil.com/app", appSalesCount: 9 }, false);
    expect(r.ok).toBe(false);
  });
});
