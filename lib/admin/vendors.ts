import type { Prisma } from "@prisma/client";
import { audit, dollars } from "@/lib/admin/audit";
import { db } from "@/lib/db";
import { toCents } from "@/lib/orders/reverse";

/** Marks ALL of a vendor's HELD payouts as FORFEITED. Returns the amount forfeited, in cents. */
export async function forfeitAllHeld(tx: Prisma.TransactionClient, vendorId: string, reason: string): Promise<number> {
  const sum = await tx.payout.aggregate({ where: { vendorId, status: "HELD" }, _sum: { amount: true } });
  await tx.payout.updateMany({ where: { vendorId, status: "HELD" }, data: { status: "FORFEITED", reason } });
  return toCents(sum._sum.amount ?? 0);
}

/**
 * Blacklists a vendor: status BLACKLISTED, ALL their deals REMOVED, ALL held payouts FORFEITED.
 * The reason is saved in the vendor's admin notes and the audit log.
 */
export async function blacklistVendor(admin: { id: string; email: string }, vendorId: string, reason: string): Promise<string> {
  if (!reason.trim()) throw new Error("A reason is required.");
  return db.$transaction(async (tx) => {
    const vendor = await tx.vendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new Error("Vendor not found.");
    if (vendor.status === "BLACKLISTED") throw new Error("Vendor is already blacklisted.");

    const note = `[${new Date().toISOString()}] ${admin.email}: BLACKLISTED. ${reason}`;
    await tx.vendor.update({ where: { id: vendorId }, data: { status: "BLACKLISTED", notes: vendor.notes ? `${vendor.notes}\n${note}` : note } });
    const removed = await tx.deal.updateMany({ where: { vendorId, status: { not: "REMOVED" } }, data: { status: "REMOVED" } });
    const forfeited = await forfeitAllHeld(tx, vendorId, `Vendor blacklisted: ${reason}`);
    await audit(tx, admin.id, "VENDOR_BLACKLISTED", "Vendor", vendorId, { reason, dealsRemoved: removed.count, forfeitedCents: forfeited });
    return `Vendor blacklisted. ${removed.count} deal(s) removed, ${dollars(forfeited)} forfeited.`;
  });
}

/** Adds a dated note (with the admin's email) to the vendor's private admin notes. */
export async function addVendorNote(admin: { id: string; email: string }, vendorId: string, text: string): Promise<string> {
  if (!text.trim()) throw new Error("Write a note first.");
  const vendor = await db.vendor.findUnique({ where: { id: vendorId } });
  if (!vendor) throw new Error("Vendor not found.");
  const line = `[${new Date().toISOString()}] ${admin.email}: ${text.trim().slice(0, 2000)}`;
  await db.vendor.update({ where: { id: vendorId }, data: { notes: vendor.notes ? `${vendor.notes}\n${line}` : line } });
  await audit(db, admin.id, "VENDOR_NOTE_ADDED", "Vendor", vendorId);
  return "Note added.";
}

/** Track record numbers for a vendor: orders, refund rate, chargeback rate, money still held. */
export async function vendorStats(vendorId: string) {
  const [byStatus, held] = await Promise.all([
    db.order.groupBy({ by: ["status"], where: { deal: { vendorId } }, _count: { _all: true } }),
    db.payout.aggregate({ where: { vendorId, status: "HELD" }, _sum: { amount: true } }),
  ]);
  const count = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  const total = byStatus.reduce((n, r) => n + r._count._all, 0);
  return {
    totalOrders: total,
    refunded: count("REFUNDED"),
    chargebacks: count("CHARGEBACK"),
    refundRate: total ? (count("REFUNDED") / total) * 100 : 0,
    chargebackRate: total ? (count("CHARGEBACK") / total) * 100 : 0,
    heldCents: toCents(held._sum.amount ?? 0),
  };
}
