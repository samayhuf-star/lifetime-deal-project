import { audit } from "@/lib/admin/audit";
import { db } from "@/lib/db";
import { importCodes } from "@/lib/deals/codes";
import { validateDealEdit } from "@/lib/vendor/validate";

type Vendor = { id: string; status: "ACTIVE" | "BLACKLISTED" };

/** Finds a deal that belongs to this vendor and is not removed. Throws otherwise. */
async function ownDeal(vendor: Vendor, dealId: string) {
  if (vendor.status !== "ACTIVE") throw new Error("Your account cannot make changes.");
  const deal = await db.deal.findFirst({ where: { id: dealId, vendorId: vendor.id } });
  if (!deal || deal.status === "REMOVED") throw new Error("Deal not found.");
  return deal;
}

/** Vendor uploads more license codes (CSV, one per line) to one of their own deals. */
export async function vendorUploadCodes(userId: string, vendor: Vendor, dealId: string, text: string): Promise<string> {
  await ownDeal(vendor, dealId);
  const { added, skipped } = await importCodes(dealId, text);
  await audit(db, userId, "CODES_UPLOADED_BY_VENDOR", "Deal", dealId, { added, skipped });
  return `${added} code(s) added, ${skipped} skipped (already there).`;
}

/**
 * Vendor proposes new title/features. The live deal is NOT changed: the proposal waits as a
 * PENDING DealEdit until an admin approves it. A second proposal replaces the pending one.
 */
export async function submitDealEdit(userId: string, vendor: Vendor, dealId: string, raw: { title: string; features: string }): Promise<string> {
  const deal = await ownDeal(vendor, dealId);
  const result = validateDealEdit(raw);
  if (!result.ok) throw new Error(result.error);
  const { title, features } = result.data;

  if (title === deal.title && JSON.stringify(features) === JSON.stringify(deal.features)) {
    throw new Error("Nothing changed.");
  }

  const pending = await db.dealEdit.findFirst({ where: { dealId, status: "PENDING" } });
  const edit = pending
    ? await db.dealEdit.update({ where: { id: pending.id }, data: { title, features } })
    : await db.dealEdit.create({ data: { dealId, vendorId: vendor.id, title, features } });
  await audit(db, userId, "DEAL_EDIT_SUBMITTED", "Deal", dealId, { editId: edit.id });
  return "Sent for approval. Your live deal stays the same until it is approved.";
}
