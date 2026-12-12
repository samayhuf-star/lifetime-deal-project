import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { validateApplication } from "@/lib/applications/validate";
import { runAiChecks } from "@/lib/ai-checks/run";

/**
 * POST /api/applications
 * A logged-in user applies to sell a product. On the first application a Vendor
 * record is created from the company details and the user's role becomes VENDOR.
 * The response contains only the new id. Scores and check results are never returned.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please log in first." }, { status: 401 });

  const vendor = await db.vendor.findUnique({ where: { userId: user.id } });
  if (vendor?.status === "BLACKLISTED") {
    return NextResponse.json({ error: "You cannot submit applications." }, { status: 403 });
  }

  const result = validateApplication(await req.json().catch(() => null), !vendor);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: 400 });
  const d = result.data;

  // Stop accidental double submits of the same product.
  if (vendor) {
    const duplicate = await db.application.findFirst({
      where: { vendorId: vendor.id, productUrl: d.productUrl },
    });
    if (duplicate) {
      return NextResponse.json({ errors: { productUrl: "You already applied for this product." } }, { status: 400 });
    }
  }

  const application = await db.$transaction(async (tx) => {
    const vendorId =
      vendor?.id ??
      (await tx.vendor.create({ data: { userId: user.id, ...d.vendor! } })).id;
    if (!vendor && user.role === "BUYER") {
      await tx.user.update({ where: { id: user.id }, data: { role: "VENDOR" } });
    }
    return tx.application.create({
      data: {
        vendorId,
        productName: d.productName,
        productUrl: d.productUrl,
        category: d.category,
        isMobileApp: d.isMobileApp,
        appStoreUrl: d.appStoreUrl,
        playStoreUrl: d.playStoreUrl,
        appSalesCount: d.appSalesCount,
        description: d.description,
        pricing: d.pricing,
        codesOrIntegration: d.codesOrIntegration,
        demoLogin: d.demoLogin,
        status: "SUBMITTED",
      },
    });
  });

  // The application is saved with status SUBMITTED, and SUBMITTED is the queue: the scheduled job
  // POST /api/jobs/ai-check picks it up, so nothing is lost if this is skipped.
  // We also try to start the check now, best effort. On serverless hosting this may be cut off
  // when the response is sent; a half-done check is put back in the queue by the job.
  void runAiChecks(application.id).catch((err) => console.error("AI checks failed to start", err));

  return NextResponse.json({ id: application.id });
}
