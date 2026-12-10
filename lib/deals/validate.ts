import { BUSINESS } from "@/config/business";

/**
 * API-level price check (the database has its own CHECK as a second guard).
 * Returns an error message, or null if the price is allowed.
 * Rules: > 0, at most 2 decimals, never above MAX_DEAL_PRICE,
 * and mobile app deals must be exactly MOBILE_APP_DEAL_PRICE.
 */
export function validateDealPrice(price: number, isMobileApp: boolean): string | null {
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
    return "Price must be a number greater than 0.";
  }
  const cents = price * 100;
  if (Math.abs(cents - Math.round(cents)) > 1e-6) return "Price can have at most 2 decimals.";

  const priceCents = Math.round(cents);
  if (priceCents > Math.round(BUSINESS.MAX_DEAL_PRICE * 100)) {
    return `Price cannot be above $${BUSINESS.MAX_DEAL_PRICE.toFixed(2)}.`;
  }
  if (isMobileApp && priceCents !== Math.round(BUSINESS.MOBILE_APP_DEAL_PRICE * 100)) {
    return `Mobile app deals must cost exactly $${BUSINESS.MOBILE_APP_DEAL_PRICE.toFixed(2)}.`;
  }
  return null;
}
