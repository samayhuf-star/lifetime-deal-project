import { audit } from "@/lib/admin/audit";
import { db } from "@/lib/db";

/** Admin approves a vendor's text change: it is copied onto the live deal. */
export async function approveEdit(adminId: string, editId: string): Promise<string> {
  return db.$transaction(async (tx) => {
    const edit = await tx.dealEdit.findUnique({ where: { id: editId }, include: { deal: true } });
    if (!edit) throw new Error("Edit not found.");
    if (edit.deal.status === "REMOVED") throw new Error("This deal was removed.");

    // Claim it: only one admin click can win.
    const claimed = await tx.dealEdit.updateMany({
      where: { id: editId, status: "PENDING" },
      data: { status: "APPROVED", reviewedAt: new Date() },
    });
    if (claimed.count !== 1) throw new Error("This edit was already handled.");

    await tx.deal.update({ where: { id: edit.dealId }, data: { title: edit.title, features: edit.features } });
    await audit(tx, adminId, "DEAL_EDIT_APPROVED", "Deal", edit.dealId, { editId });
    return "Edit approved and published.";
  });
}

/** Admin declines a vendor's text change. The optional note is shown to the vendor. */
export async function declineEdit(adminId: string, editId: string, note: string): Promise<string> {
  const claimed = await db.dealEdit.updateMany({
    where: { id: editId, status: "PENDING" },
    data: { status: "DECLINED", reviewedAt: new Date(), adminNote: note.trim().slice(0, 500) || null },
  });
  if (claimed.count !== 1) throw new Error("This edit was already handled.");
  const edit = await db.dealEdit.findUniqueOrThrow({ where: { id: editId } });
  await audit(db, adminId, "DEAL_EDIT_DECLINED", "Deal", edit.dealId, { editId, note });
  return "Edit declined.";
}
