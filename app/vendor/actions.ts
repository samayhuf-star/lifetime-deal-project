"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireVendor } from "@/lib/auth/vendor";
import { submitDealEdit, vendorUploadCodes } from "@/lib/vendor/edits";

/**
 * Runs one vendor action. Server actions are public endpoints, so the vendor check happens
 * HERE for every action. The result (or error) is shown on `path` after a redirect.
 */
async function act(path: string, fn: (ctx: Awaited<ReturnType<typeof requireVendor>>) => Promise<string>): Promise<never> {
  const ctx = await requireVendor();
  let message = "";
  let failed = false;
  try {
    message = await fn(ctx);
  } catch (err) {
    failed = true;
    message = (err as Error).message;
  }
  revalidatePath(path);
  redirect(`${path}?${failed ? "error" : "ok"}=${encodeURIComponent(message)}`);
}

const text = (f: FormData, key: string) => String(f.get(key) ?? "");

export async function uploadCodesAction(f: FormData) {
  const dealId = text(f, "dealId").trim();
  return act(`/vendor/deals/${dealId}`, async ({ user, vendor }) => {
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a CSV file.");
    if (file.size > 2_000_000) throw new Error("File is too large (max 2 MB).");
    return vendorUploadCodes(user.id, vendor, dealId, await file.text());
  });
}

export async function submitEditAction(f: FormData) {
  const dealId = text(f, "dealId").trim();
  return act(`/vendor/deals/${dealId}`, ({ user, vendor }) =>
    submitDealEdit(user.id, vendor, dealId, { title: text(f, "title"), features: text(f, "features") })
  );
}
