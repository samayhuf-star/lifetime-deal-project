import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * POST /api/affiliate/click  { code }
 * Records one visit through an affiliate link. Called once by components/AffiliateClickBeacon.tsx (in the visitor's browser) when a visitor
 * arrives with a NEW ?ref= code (a repeat visit with the same cookie is not counted again).
 * Unknown codes are ignored. Always answers ok, so it reveals nothing about which codes exist.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code : "";
  if (/^[A-Za-z0-9_-]{1,64}$/.test(code)) {
    const affiliate = await db.user.findUnique({ where: { affiliateCode: code }, select: { id: true } });
    if (affiliate) await db.affiliateClick.create({ data: { affiliateUserId: affiliate.id } });
  }
  return NextResponse.json({ ok: true });
}
