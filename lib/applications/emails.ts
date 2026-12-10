import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";

/**
 * Polite "we'll get back to you" email for an application put ON_HOLD.
 * There are no rejections, and the email never gives a reason, score or check result.
 * Called by the AI check (Phase 6) and the admin panel (Phase 7).
 */
export async function sendOnHoldEmail(applicationId: string): Promise<void> {
  const app = await db.application.findUnique({
    where: { id: applicationId },
    select: { productName: true, vendor: { select: { user: { select: { email: true } } } } },
  });
  if (!app) return;

  await sendEmail(
    app.vendor.user.email,
    `Your application for ${app.productName}`,
    `Hello,\n\nThank you for applying to sell ${app.productName} on our marketplace.\n\n` +
      `We need a little more time before we can move forward. We will get back to you soon.\n\n` +
      `You do not need to do anything right now.\n\nThe team`
  );
}
