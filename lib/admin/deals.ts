import { BUSINESS } from "@/config/business";
import { audit, dollars } from "@/lib/admin/audit";
import { blacklistVendor, forfeitAllHeld } from "@/lib/admin/vendors";
import { db } from "@/lib/db";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export type RemoveReason = "BROKEN_SOFTWARE" | "EXCLUSIVITY_BREACH" | "OTHER";

/** The earliest moment a deal for this application may go live (submission + REVIEW_MIN_HOURS). */
export const earliestPublish = (submittedAt: Date) => new Date(submittedAt.getTime() + BUSINESS.REVIEW_MIN_HOURS * HOUR);

/**
 * Takes a DRAFT deal live. Rules enforced here (not only in the UI):
 *  - never earlier than REVIEW_MIN_HOURS after the application was submitted,
 *  - the vendor must not be blacklisted,
 *  - the deal must have at least one unused license code.
 * Sets monitorUntil (+15 days) and exclusiveUntil (+90 days) and marks the application LIVE.
 */
export async function goLive(adminId: string, dealId: string): Promise<string> {
  const deal = await db.deal.findUnique({ where: { id: dealId }, include: { application: true, vendor: true } });
  if (!deal) throw new Error("Deal not found.");
  if (deal.status !== "DRAFT") throw new Error(`Only DRAFT deals can go live (this one is ${deal.status}).`);
  if (deal.vendor.status !== "ACTIVE") throw new Error("This vendor is blacklisted.");

  const earliest = earliestPublish(deal.application.submittedAt);
  if (Date.now() < earliest.getTime()) {
    throw new Error(`Too early. A deal cannot be published before ${earliest.toLocaleString()} (${BUSINESS.REVIEW_MIN_HOURS} hours after submission).`);
  }
  const freeCodes = await db.licenseCode.count({ where: { dealId, assignedToOrderId: null } });
  if (freeCodes === 0) throw new Error("Upload license codes before going live.");

  const now = new Date();
  await db.$transaction(async (tx) => {
    const moved = await tx.deal.updateMany({
      where: { id: dealId, status: "DRAFT" },
      data: {
        status: "LIVE",
        liveAt: now,
        monitorUntil: new Date(now.getTime() + BUSINESS.POST_LAUNCH_MONITOR_DAYS * DAY),
        exclusiveUntil: new Date(now.getTime() + BUSINESS.EXCLUSIVITY_DAYS * DAY),
      },
    });
    if (moved.count !== 1) throw new Error("Deal status changed. Reload and try again.");
    await tx.application.update({ where: { id: deal.applicationId }, data: { status: "LIVE" } });
    await audit(tx, adminId, "DEAL_LIVE", "Deal", dealId);
  });
  return "Deal is live.";
}

/** LIVE -> PAUSED. */
export async function pauseDeal(adminId: string, dealId: string): Promise<string> {
  const moved = await db.deal.updateMany({ where: { id: dealId, status: "LIVE" }, data: { status: "PAUSED" } });
  if (moved.count !== 1) throw new Error("Only LIVE deals can be paused.");
  await audit(db, adminId, "DEAL_PAUSED", "Deal", dealId);
  return "Deal paused.";
}

/** PAUSED -> LIVE again (dates are not changed). Not for blacklisted vendors. */
export async function resumeDeal(adminId: string, dealId: string): Promise<string> {
  const deal = await db.deal.findUnique({ where: { id: dealId }, include: { vendor: true } });
  if (!deal || deal.status !== "PAUSED") throw new Error("Only PAUSED deals can be resumed.");
  if (deal.vendor.status !== "ACTIVE") throw new Error("This vendor is blacklisted.");
  await db.deal.update({ where: { id: dealId }, data: { status: "LIVE" } });
  await audit(db, adminId, "DEAL_RESUMED", "Deal", dealId);
  return "Deal is live again.";
}

/**
 * Removes a deal. The reason decides what else happens:
 *  - BROKEN_SOFTWARE: the vendor is blacklisted (all their deals removed, all held money forfeited).
 *  - EXCLUSIVITY_BREACH: ALL of the vendor's held money is forfeited.
 *  - OTHER: only this deal is removed.
 */
export async function removeDeal(
  admin: { id: string; email: string },
  dealId: string,
  reason: RemoveReason,
  note: string
): Promise<string> {
  const deal = await db.deal.findUnique({ where: { id: dealId }, include: { vendor: true } });
  if (!deal) throw new Error("Deal not found.");
  if (deal.status === "REMOVED") throw new Error("Deal is already removed.");
  if (!["BROKEN_SOFTWARE", "EXCLUSIVITY_BREACH", "OTHER"].includes(reason)) throw new Error("Pick a reason.");
  if (reason === "OTHER" && !note.trim()) throw new Error("Please write a note for reason 'Other'.");

  await db.deal.update({ where: { id: dealId }, data: { status: "REMOVED" } });
  await audit(db, admin.id, "DEAL_REMOVED", "Deal", dealId, { reason, note });

  if (reason === "BROKEN_SOFTWARE") {
    if (deal.vendor.status === "ACTIVE") return `Deal removed. ${await blacklistVendor(admin, deal.vendorId, `Broken software: ${deal.title}. ${note}`)}`;
    return "Deal removed.";
  }
  if (reason === "EXCLUSIVITY_BREACH") {
    const forfeited = await db.$transaction((tx) => forfeitAllHeld(tx, deal.vendorId, `Exclusivity breach: ${deal.title}`));
    await audit(db, admin.id, "HELD_MONEY_FORFEITED", "Vendor", deal.vendorId, { forfeitedCents: forfeited, reason: "EXCLUSIVITY_BREACH" });
    return `Deal removed. ${dollars(forfeited)} of held vendor money forfeited.`;
  }
  return "Deal removed.";
}
