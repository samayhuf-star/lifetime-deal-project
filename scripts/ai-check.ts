// Run AI checks by hand.
//   npm run ai-check -- <applicationId>   re-run for one application (also works on ON_HOLD / MANUAL_REVIEW)
//   npm run ai-check -- --stuck           run for applications left unchecked (e.g. the server restarted mid-check)
import { runAiChecks } from "@/lib/ai-checks/run";
import { db } from "@/lib/db";
import { processAiQueue } from "@/lib/jobs/ai-queue";

async function main() {
  const arg = process.argv[2];

  if (arg === "--stuck") {
    // Same logic as POST /api/jobs/ai-check, but with no limit and no time budget.
    const r = await processAiQueue({});
    console.log(`Done: ${r.checked} application(s) checked, ${r.requeued} stuck one(s) re-queued.`);
    return;
  }

  if (!arg) {
    console.log("Usage: npm run ai-check -- <applicationId>  |  npm run ai-check -- --stuck");
    return;
  }

  // Re-run for one application. Never touch applications that are already APPROVED or LIVE.
  const reset = await db.application.updateMany({
    where: { id: arg, status: { in: ["SUBMITTED", "AI_CHECKING", "MANUAL_REVIEW", "ON_HOLD"] } },
    data: { status: "SUBMITTED" },
  });
  if (reset.count !== 1) {
    console.log("Application not found, or it is already approved/live.");
    return;
  }
  await runAiChecks(arg);
  const app = await db.application.findUnique({ where: { id: arg }, select: { status: true, aiScore: true, aiReport: true } });
  console.log("Status:", app?.status, "| Score:", app?.aiScore);
  console.log(JSON.stringify(app?.aiReport, null, 2));
}

main().finally(() => db.$disconnect());
