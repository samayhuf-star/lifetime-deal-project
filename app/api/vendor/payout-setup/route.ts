import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";

/**
 * POST /api/vendor/payout-setup
 * Starts (or continues) the vendor's payout account setup with Stripe Connect.
 * Creates the account the first time and saves its id, then sends the vendor to Stripe's
 * hosted page. Blacklisted vendors cannot do this. Answers with a redirect.
 */
export async function POST() {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const back = (msg: string) => NextResponse.redirect(new URL(`/vendor?error=${encodeURIComponent(msg)}`, appUrl), 303);

  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", appUrl), 303);
  const vendor = await db.vendor.findUnique({ where: { userId: user.id } });
  if (!vendor) return NextResponse.redirect(new URL("/sell", appUrl), 303);
  if (vendor.status !== "ACTIVE") return back("Your account cannot make changes.");

  try {
    const provider = getPaymentProvider();
    let accountId = vendor.payoutAccountId;
    if (!accountId) {
      const country = /^[A-Za-z]{2}$/.test(vendor.country.trim()) ? vendor.country.trim().toUpperCase() : null;
      accountId = (await provider.createPayoutAccount({ email: user.email, country })).accountId;
      await db.vendor.update({ where: { id: vendor.id }, data: { payoutAccountId: accountId } });
    }
    const url = await provider.createPayoutOnboardingUrl({
      accountId,
      returnUrl: `${appUrl}/vendor?ok=${encodeURIComponent("Payout details saved. If Stripe asked for more, you can continue any time.")}`,
      refreshUrl: `${appUrl}/vendor?error=${encodeURIComponent("The setup link expired. Click the button again.")}`,
    });
    return NextResponse.redirect(url, 303);
  } catch (err) {
    console.error("Payout setup failed", err);
    return back("Could not start payout setup. Please try again.");
  }
}
