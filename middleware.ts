import { NextResponse, type NextRequest } from "next/server";
import { BUSINESS } from "@/config/business";

/**
 * Affiliate tracking: when a page is opened with ?ref=CODE, remember the code
 * in a cookie for AFFILIATE_COOKIE_DAYS (the newest link wins).
 * The click itself is counted by components/AffiliateClickBeacon.tsx (a short browser request
 * to /api/affiliate/click), because middleware must stay fast and cannot reliably call the server.
 * Only a NEW code (different from the cookie the visitor already has) leaves a short-lived
 * "ref_click" note for the beacon, so a repeat visit with the same code is not counted again.
 */
export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const ref = req.nextUrl.searchParams.get("ref");
  if (ref && /^[A-Za-z0-9_-]{1,64}$/.test(ref)) {
    if (req.cookies.get("ref")?.value !== ref) {
      // Readable by the beacon on purpose (the code is public: it is in the link itself).
      res.cookies.set("ref_click", ref, { httpOnly: false, sameSite: "lax", path: "/", maxAge: BUSINESS.AFFILIATE_CLICK_NOTE_SECONDS });
    }
    res.cookies.set("ref", ref, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: BUSINESS.AFFILIATE_COOKIE_DAYS * 24 * 60 * 60,
    });
  }
  return res;
}

// Skip API routes, Next internals and static files.
export const config = { matcher: ["/((?!api|_next|.*\\..*).*)"] };
