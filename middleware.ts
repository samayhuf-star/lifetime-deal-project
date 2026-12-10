import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { BUSINESS } from "@/config/business";

/**
 * Affiliate tracking: when a page is opened with ?ref=CODE, remember the code
 * in a cookie for AFFILIATE_COOKIE_DAYS (the newest link wins) and count one click.
 * A visitor who already has the same code in their cookie is not counted again.
 */
export function middleware(req: NextRequest, event: NextFetchEvent) {
  const res = NextResponse.next();
  const ref = req.nextUrl.searchParams.get("ref");
  if (ref && /^[A-Za-z0-9_-]{1,64}$/.test(ref)) {
    if (req.cookies.get("ref")?.value !== ref) {
      // Count the click without making the visitor wait.
      event.waitUntil(
        fetch(new URL("/api/affiliate/click", req.nextUrl.origin), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: ref }),
        }).catch(() => undefined)
      );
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
