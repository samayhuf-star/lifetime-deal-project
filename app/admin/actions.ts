"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addVendorNote, blacklistVendor } from "@/lib/admin/vendors";
import { approveApplication, holdApplication } from "@/lib/admin/applications";
import { createCoupon, expireCoupon } from "@/lib/admin/coupons";
import { approveEdit, declineEdit } from "@/lib/admin/edits";
import { goLive, pauseDeal, removeDeal, resumeDeal, type RemoveReason } from "@/lib/admin/deals";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { importCodes } from "@/lib/deals/codes";
import { approveRefund } from "@/lib/orders/actions";

type Admin = { id: string; email: string };

/**
 * Runs one admin action. Server actions are public endpoints, so the admin check happens
 * HERE for every action. The result (or error message) is shown on `path` after a redirect.
 */
async function act(path: string, fn: (admin: Admin) => Promise<string>): Promise<never> {
  const admin = await requireAdmin();
  let message = "";
  let failed = false;
  try {
    message = await fn({ id: admin.id, email: admin.email });
  } catch (err) {
    failed = true;
    message = (err as Error).message;
  }
  revalidatePath(path);
  redirect(`${path}?${failed ? "error" : "ok"}=${encodeURIComponent(message)}`);
}

/** Reads a trimmed text field from a form. */
const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();
/** Splits a textarea into non-empty trimmed lines. */
const lines = (value: string) => value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export async function approveAction(f: FormData) {
  const id = text(f, "applicationId");
  return act(`/admin/applications/${id}`, (admin) =>
    approveApplication(admin.id, id, {
      title: text(f, "title"),
      category: text(f, "category"),
      price: Number(text(f, "price")),
      originalPrice: Number(text(f, "originalPrice")),
      features: lines(text(f, "features")),
      images: lines(text(f, "images")),
      includesAiCredits: f.get("includesAiCredits") === "on",
      creditsIncluded: text(f, "creditsIncluded") ? Number(text(f, "creditsIncluded")) : null,
      topupCredits: text(f, "topupCredits") ? Number(text(f, "topupCredits")) : null,
      topupPrice: text(f, "topupPrice") ? Number(text(f, "topupPrice")) : null,
    })
  );
}

export async function holdAction(f: FormData) {
  const id = text(f, "applicationId");
  return act(`/admin/applications/${id}`, (admin) => holdApplication(admin.id, id));
}

export async function noteAction(f: FormData) {
  const applicationId = text(f, "applicationId");
  return act(`/admin/applications/${applicationId}`, async (admin) => {
    const app = await db.application.findUnique({ where: { id: applicationId }, select: { vendorId: true, productName: true } });
    if (!app) throw new Error("Application not found.");
    return addVendorNote(admin, app.vendorId, `(${app.productName}) ${text(f, "note")}`);
  });
}

export async function goLiveAction(f: FormData) {
  const id = text(f, "dealId");
  return act(`/admin/deals/${id}`, (admin) => goLive(admin.id, id));
}

export async function pauseAction(f: FormData) {
  const id = text(f, "dealId");
  return act(`/admin/deals/${id}`, (admin) => pauseDeal(admin.id, id));
}

export async function resumeAction(f: FormData) {
  const id = text(f, "dealId");
  return act(`/admin/deals/${id}`, (admin) => resumeDeal(admin.id, id));
}

export async function removeAction(f: FormData) {
  const id = text(f, "dealId");
  return act(`/admin/deals/${id}`, (admin) => removeDeal(admin, id, text(f, "reason") as RemoveReason, text(f, "note")));
}

export async function uploadCodesAction(f: FormData) {
  const id = text(f, "dealId");
  return act(`/admin/deals/${id}`, async (admin) => {
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a CSV file.");
    if (file.size > 2_000_000) throw new Error("File is too large (max 2 MB).");
    const deal = await db.deal.findUnique({ where: { id } });
    if (!deal || deal.status === "REMOVED") throw new Error("Deal not found or removed.");
    const { added, skipped } = await importCodes(id, await file.text());
    await db.auditLog.create({ data: { actorId: admin.id, action: "CODES_UPLOADED", entity: "Deal", entityId: id, data: { added, skipped } } });
    return `${added} code(s) added, ${skipped} skipped (already there).`;
  });
}

export async function approveEditAction(f: FormData) {
  return act("/admin/edits", (admin) => approveEdit(admin.id, text(f, "editId")));
}

export async function declineEditAction(f: FormData) {
  return act("/admin/edits", (admin) => declineEdit(admin.id, text(f, "editId"), text(f, "note")));
}

export async function refundAction(f: FormData) {
  const id = text(f, "orderId");
  const feeDollars = Number(text(f, "fee") || "0");
  return act("/admin/refunds", (admin) => {
    if (!Number.isFinite(feeDollars) || feeDollars < 0) throw new Error("Fee must be 0 or more.");
    return approveRefund(admin.id, id, Math.round(feeDollars * 100));
  });
}

export async function blacklistAction(f: FormData) {
  const id = text(f, "vendorId");
  return act(`/admin/vendors/${id}`, (admin) => blacklistVendor(admin, id, text(f, "reason")));
}

export async function createCouponAction(f: FormData) {
  return act("/admin/coupons", (admin) =>
    createCoupon(admin.id, {
      code: text(f, "code"),
      percentOff: Number(text(f, "percentOff")),
      expiresAt: text(f, "expiresAt") ? new Date(text(f, "expiresAt")) : null,
      maxUses: text(f, "maxUses") ? Number(text(f, "maxUses")) : null,
    })
  );
}

export async function expireCouponAction(f: FormData) {
  return act("/admin/coupons", (admin) => expireCoupon(admin.id, text(f, "couponId")));
}
