import { audit } from "@/lib/admin/audit";
import { sendOnHoldEmail } from "@/lib/applications/emails";
import { createDeal } from "@/lib/deals/create";
import { db } from "@/lib/db";

export type ApproveInput = {
  title: string;
  category: string;
  price: number;
  originalPrice: number;
  features: string[];
  images: string[];
  includesAiCredits: boolean;
  creditsIncluded: number | null;
  topupCredits: number | null;
  topupPrice: number | null;
};

/**
 * Approves an application (from MANUAL_REVIEW or ON_HOLD): creates the Deal as DRAFT with
 * the details the admin typed, and sets the application to APPROVED. The price is checked by
 * createDeal() (cap, and exact mobile price). Going live is a separate step (goLive).
 */
export async function approveApplication(adminId: string, applicationId: string, input: ApproveInput): Promise<string> {
  if (!input.title.trim() || !input.category.trim()) throw new Error("Title and category are required.");
  if (input.features.length === 0) throw new Error("Add at least one feature.");
  if (input.includesAiCredits && !(input.creditsIncluded && input.creditsIncluded > 0)) {
    throw new Error("AI tools must give buyers real usage credits. Enter how many.");
  }
  for (const url of input.images) {
    if (!/^https:\/\/\S+$/.test(url)) throw new Error(`Image address must start with https:// (${url.slice(0, 40)})`);
  }

  return db.$transaction(async (tx) => {
    const app = await tx.application.findUnique({ where: { id: applicationId }, include: { vendor: true, deal: true } });
    if (!app) throw new Error("Application not found.");
    if (app.status !== "MANUAL_REVIEW" && app.status !== "ON_HOLD") throw new Error(`Cannot approve an application that is ${app.status}.`);
    if (app.deal) throw new Error("A deal already exists for this application.");
    if (app.vendor.status !== "ACTIVE") throw new Error("This vendor is blacklisted.");

    const deal = await createDeal({ applicationId, ...input, creditsIncluded: input.includesAiCredits ? input.creditsIncluded : null,
      topupCredits: input.includesAiCredits ? input.topupCredits : null,
      topupPrice: input.includesAiCredits ? input.topupPrice : null }, tx);
    await tx.application.update({ where: { id: applicationId }, data: { status: "APPROVED", reviewedAt: new Date() } });
    await audit(tx, adminId, "APPLICATION_APPROVED", "Application", applicationId, { dealId: deal.id, price: input.price });
    return "Approved. A DRAFT deal was created: upload license codes, then go live.";
  });
}

/** Puts an application ON_HOLD (never "rejected") and sends the polite email. */
export async function holdApplication(adminId: string, applicationId: string): Promise<string> {
  const moved = await db.application.updateMany({
    where: { id: applicationId, status: { in: ["SUBMITTED", "AI_CHECKING", "MANUAL_REVIEW"] } },
    data: { status: "ON_HOLD", reviewedAt: new Date() },
  });
  if (moved.count !== 1) throw new Error("Only applications that are waiting for review can be put on hold.");
  await audit(db, adminId, "APPLICATION_ON_HOLD", "Application", applicationId);
  try {
    await sendOnHoldEmail(applicationId);
  } catch (err) {
    console.error("On-hold email failed", err);
  }
  return "Put on hold. The vendor was sent a polite email.";
}
