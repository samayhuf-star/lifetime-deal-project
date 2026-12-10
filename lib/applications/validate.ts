import { BUSINESS } from "../../config/business";

/** Clean, trusted data produced by validateApplication(). */
export type CleanApplication = {
  vendor: { companyName: string; website: string; country: string; previousLaunchesCount: number } | null;
  productName: string;
  productUrl: string;
  category: string;
  isMobileApp: boolean;
  appStoreUrl: string | null;
  playStoreUrl: string | null;
  appSalesCount: number | null;
  description: string;
  pricing: string;
  codesOrIntegration: string;
  demoLogin: string | null;
};

export type ValidationResult =
  | { ok: true; data: CleanApplication }
  | { ok: false; errors: Record<string, string> }; // field name -> message

/** Trimmed string, or "" if the value is not a string. */
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** True if the text is a valid http(s) URL no longer than 500 chars. */
function isUrl(value: string): URL | null {
  if (value.length > 500) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Checks the application form. `needsVendor` is true when this user has no Vendor
 * record yet, so company details are also required. Pure function (easy to test).
 * Mobile apps need at least one store link and at least MOBILE_APP_MIN_SALES sales.
 */
export function validateApplication(raw: unknown, needsVendor: boolean): ValidationResult {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};

  /** Required text field with a max length. */
  const required = (field: string, label: string, max: number) => {
    const value = str(b[field]);
    if (!value) errors[field] = `${label} is required.`;
    else if (value.length > max) errors[field] = `${label} is too long (max ${max} characters).`;
    return value;
  };
  /** Required URL field. */
  const requiredUrl = (field: string, label: string) => {
    const value = required(field, label, 500);
    if (value && !isUrl(value)) errors[field] = `${label} must be a valid web address (https://…).`;
    return value;
  };

  // Company details (first application only).
  let vendor: CleanApplication["vendor"] = null;
  if (needsVendor) {
    const companyName = required("companyName", "Company name", 200);
    const website = requiredUrl("website", "Company website");
    const country = required("country", "Country", 100);
    const launches = Number(b.previousLaunchesCount);
    if (!Number.isInteger(launches) || launches < 0 || launches > 1000) {
      errors.previousLaunchesCount = "Enter a whole number, 0 or more.";
    }
    vendor = { companyName, website, country, previousLaunchesCount: launches };
  }

  // Product details.
  const productName = required("productName", "Product name", 200);
  const productUrl = requiredUrl("productUrl", "Product website");
  const category = required("category", "Category", 100);
  const description = required("description", "Description", 5000);
  const pricing = required("pricing", "Current pricing", 2000);
  const codesOrIntegration = required("codesOrIntegration", "How buyers get access", 2000);
  const demoLogin = str(b.demoLogin);
  if (demoLogin.length > 1000) errors.demoLogin = "Demo login is too long (max 1000 characters).";

  // Mobile app rules.
  const isMobileApp = b.isMobileApp === true;
  let appStoreUrl: string | null = null;
  let playStoreUrl: string | null = null;
  let appSalesCount: number | null = null;
  if (isMobileApp) {
    const apple = str(b.appStoreUrl);
    const play = str(b.playStoreUrl);
    if (!apple && !play) errors.appStoreUrl = "Give your App Store or Google Play link.";
    if (apple) {
      const url = isUrl(apple);
      if (!url || !url.hostname.endsWith("apple.com")) errors.appStoreUrl = "Enter a valid App Store link.";
      else appStoreUrl = apple;
    }
    if (play) {
      const url = isUrl(play);
      if (!url || url.hostname !== "play.google.com") errors.playStoreUrl = "Enter a valid Google Play link.";
      else playStoreUrl = play;
    }
    appSalesCount = Number(b.appSalesCount);
    if (!Number.isInteger(appSalesCount) || appSalesCount < BUSINESS.MOBILE_APP_MIN_SALES) {
      errors.appSalesCount = `Mobile apps need at least ${BUSINESS.MOBILE_APP_MIN_SALES} sales so far.`;
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      vendor, productName, productUrl, category, isMobileApp, appStoreUrl, playStoreUrl,
      appSalesCount, description, pricing, codesOrIntegration, demoLogin: demoLogin || null,
    },
  };
}
