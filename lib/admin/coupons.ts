import { audit } from "@/lib/admin/audit";
import { db } from "@/lib/db";

/** Creates a coupon. Code is stored in capitals. percentOff is 1-100. expiresAt and maxUses are optional. */
export async function createCoupon(
  adminId: string,
  input: { code: string; percentOff: number; expiresAt: Date | null; maxUses: number | null }
): Promise<string> {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new Error("Code must be 3-40 letters, numbers, - or _.");
  if (!Number.isInteger(input.percentOff) || input.percentOff < 1 || input.percentOff > 100) throw new Error("Percent off must be 1 to 100.");
  if (input.maxUses !== null && (!Number.isInteger(input.maxUses) || input.maxUses < 1)) throw new Error("Max uses must be 1 or more.");
  if (input.expiresAt && Number.isNaN(input.expiresAt.getTime())) throw new Error("Invalid expiry date.");
  if (await db.coupon.findUnique({ where: { code } })) throw new Error("That code already exists.");

  const coupon = await db.coupon.create({ data: { code, percentOff: input.percentOff, expiresAt: input.expiresAt, maxUses: input.maxUses } });
  await audit(db, adminId, "COUPON_CREATED", "Coupon", coupon.id, { code, percentOff: input.percentOff });
  return `Coupon ${code} created.`;
}

/** Expires a coupon right now. */
export async function expireCoupon(adminId: string, couponId: string): Promise<string> {
  await db.coupon.update({ where: { id: couponId }, data: { expiresAt: new Date() } });
  await audit(db, adminId, "COUPON_EXPIRED", "Coupon", couponId);
  return "Coupon expired.";
}
