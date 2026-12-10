import { NextResponse } from "next/server";
import { BUSINESS } from "@/config/business";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST /api/credits/checkout  { dealId }
 * Buys the deal's extra-credits pack (one pack per purchase). Only for LIVE AI deals that have a pack,
 * and only for buyers who already own the deal. No coupons or affiliate on top-ups.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Please log in first.", 401);

  const body = await req.json().catch(() => null);
  const deal = await db.deal.findFirst({
    where: { id: String(body?.dealId ?? ""), status: "LIVE", includesAiCredits: true, topupCredits: { not: null }, topupPrice: { not: null } },
  });
  if (!deal || !deal.topupCredits || !deal.topupPrice) return fail("Credit top-ups are not available for this deal.", 404);

  const owns = await db.order.findFirst({ where: { buyerId: user.id, dealId: deal.id, status: "PAID", creditTopup: null } });
  if (!owns) return fail("You need to own this deal to buy more credits.", 403);

  const amountCents = Math.round(Number(deal.topupPrice) * 100);
  if (amountCents < Math.round(BUSINESS.MIN_CARD_CHARGE * 100)) return fail("This total is below the minimum card payment.", 400);

  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const { url } = await getPaymentProvider().createCheckout({
    buyerEmail: user.email,
    productName: `${deal.topupCredits.toLocaleString()} extra credits for ${deal.title}`,
    amountCents,
    successUrl: `${appUrl}/dashboard?paid=1`,
    cancelUrl: `${appUrl}/deals/${deal.slug}`,
    metadata: { kind: "credit_topup", buyerId: user.id, dealId: deal.id, credits: String(deal.topupCredits) },
  });
  return NextResponse.json({ url });
}
