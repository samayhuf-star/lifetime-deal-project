import type { Prisma } from "@prisma/client";
import { sendOnHoldEmail } from "@/lib/applications/emails";
import { reviewWithBedrock } from "@/lib/ai-checks/bedrock";
import { checkDomain } from "@/lib/ai-checks/domain";
import { scoreApplication } from "@/lib/ai-checks/score";
import { checkDemoLogin, checkWebsite } from "@/lib/ai-checks/website";
import { db } from "@/lib/db";

/**
 * Runs all AI checks for one application and saves the result:
 *   aiReport (internal JSON), aiScore, domainAgeDays, and the new status
 *   (MANUAL_REVIEW or ON_HOLD). ON_HOLD also sends the polite "we'll get back to you" email.
 * Only starts if the application is still SUBMITTED, so it cannot run twice at once.
 * If something unexpected breaks, the application goes to MANUAL_REVIEW with the error
 * saved, so a human looks at it (the vendor is not punished for our problem).
 */
export async function runAiChecks(applicationId: string): Promise<void> {
  const claimed = await db.application.updateMany({
    where: { id: applicationId, status: "SUBMITTED" },
    data: { status: "AI_CHECKING" },
  });
  if (claimed.count !== 1) return;

  const app = await db.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { vendor: { select: { previousLaunchesCount: true } } },
  });

  try {
    // Domain + website at the same time, then the checks that need the website text.
    const [domain, site] = await Promise.all([checkDomain(app.productUrl), checkWebsite(app.productUrl)]);
    const [demo, ai] = await Promise.all([
      checkDemoLogin(app.demoLogin),
      reviewWithBedrock({
        productName: app.productName,
        category: app.category,
        description: app.description,
        pricing: app.pricing,
        websiteText: site.text,
      }),
    ]);

    const result = scoreApplication({
      domain, website: site.report, demo, ai, previousLaunches: app.vendor.previousLaunchesCount,
    });
    const report = {
      version: 1,
      ranAt: new Date().toISOString(),
      domain, website: site.report, demo, ai,
      previousLaunches: app.vendor.previousLaunchesCount,
      ...result,
    };

    await db.application.update({
      where: { id: applicationId },
      data: {
        aiScore: result.score,
        aiReport: report as unknown as Prisma.InputJsonValue,
        domainAgeDays: domain.ageDays,
        status: result.outcome,
      },
    });
    await db.auditLog.create({
      data: {
        actorId: "system", action: "AI_CHECK_COMPLETED", entity: "Application", entityId: applicationId,
        data: { score: result.score, outcome: result.outcome, hardFails: result.hardFails },
      },
    });

    if (result.outcome === "ON_HOLD") {
      try {
        await sendOnHoldEmail(applicationId);
      } catch (err) {
        console.error("On-hold email failed for application", applicationId, err);
      }
    }
  } catch (err) {
    console.error("AI checks crashed for application", applicationId, err);
    await db.application.update({
      where: { id: applicationId },
      data: {
        status: "MANUAL_REVIEW",
        aiReport: { version: 1, error: (err as Error).message } as Prisma.InputJsonValue,
      },
    });
  }
}
