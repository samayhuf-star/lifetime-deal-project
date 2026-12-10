import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";

/**
 * Use at the top of every vendor page AND every vendor action.
 * Not logged in -> login. No vendor record yet -> the "Sell your software" page.
 * A blacklisted vendor still gets in (to see their payout table), but actions check the status.
 */
export async function requireVendor() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const vendor = await db.vendor.findUnique({ where: { userId: user.id } });
  if (!vendor) redirect("/sell");
  return { user, vendor };
}
