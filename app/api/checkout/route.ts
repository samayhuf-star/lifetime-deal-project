import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { BUSINESS } from "@/config/business";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";

/** Small helper: JSON error response. */
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST /api/checkout  { dealId, quantity, couponCode? }
 * Must be logged in. Checks stock, coupon and affiliate cookie, then returns
 * the Stripe payment page URL. The order itself is created by the webhook, after payment.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in first.", 401);

  const body = await req.json().catch(() => null);
  const quantity = Number(body?.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) return fail("Quantity must be 1 or more.", 400);

  const deal = await db.deal.findFirst({ where: { id: String(body?.dealId ?? ""), status: "LIVE" } });
  if (!deal) return fail("Deal not found.", 404);

  // Stock = unassigned license codes.
  const available = await db.licenseCode.count({ where: { dealId: deal.id, assignedToOrderId: null } });
  if (quantity > available) {
    return fail(available === 0 ? "Sold out." : `Only ${available} left.`, 400);
  }

  // Coupon (optional): must exist, not be expired, not be used up.
  let coupon = null;
  const couponCode = typeof body?.couponCode === "string" ? body.couponCode.trim() : "";
  if (couponCode) {
    coupon = await db.coupon.findFirst({ where: { code: { equals: couponCode, mode: "insensitive" } } });
    if (!coupon || (coupon.expiresAt && coupon.expiresAt < new Date())) return fail("Invalid or expired coupon.", 400);
    if (coupon.maxUses !== null && (await db.order.count({ where: { couponId: coupon.id } })) >= coupon.maxUses) {
      return fail("This coupon has been fully used.", 400);
    }
  }

  // Affiliate cookie (optional). You cannot refer yourself.
  let affiliateUserId = "";
  const ref = (await cookies()).get("ref")?.value;
  if (ref) {
    const affiliate = await db.user.findUnique({ where: { affiliateCode: ref } });
    if (affiliate && affiliate.id !== user.id && !affiliate.isBlacklisted) affiliateUserId = affiliate.id;
  }

  // Money in cents.
  const listPriceCents = Math.round(Number(deal.price) * 100) * quantity;
  const amountCents = coupon
    ? Math.round((listPriceCents * (100 - coupon.percentOff)) / 100)
    : listPriceCents;
  if (amountCents < Math.round(BUSINESS.MIN_CARD_CHARGE * 100)) {
    return fail("This total is below the minimum card payment.", 400);
  }

  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const { url } = await getPaymentProvider().createCheckout({
    buyerEmail: user.email,
    productName: quantity > 1 ? `${deal.title} × ${quantity}` : deal.title,
    amountCents,
    successUrl: `${appUrl}/dashboard?paid=1`,
    cancelUrl: `${appUrl}/deals/${deal.slug}`,
    metadata: {
      buyerId: user.id,
      dealId: deal.id,
      quantity: String(quantity),
      listPriceCents: String(listPriceCents),
      couponId: coupon?.id ?? "",
      affiliateUserId,
    },
  });

  return NextResponse.json({ url });
}
