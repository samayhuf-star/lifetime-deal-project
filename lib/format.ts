/** Formats a price (number or Prisma Decimal) as dollars, e.g. 19.99 -> "$19.99". */
export function formatPrice(value: unknown): string {
  return `$${Number(value).toFixed(2)}`;
}

/** Percentage saved vs the original price, rounded (0 if no saving). */
export function discountPercent(price: unknown, originalPrice: unknown): number {
  const p = Number(price);
  const o = Number(originalPrice);
  if (!(o > p)) return 0;
  return Math.round(((o - p) / o) * 100);
}

/** Turns a title into a URL-safe slug: "My Tool!" -> "my-tool". */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
