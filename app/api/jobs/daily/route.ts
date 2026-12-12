import { NextResponse } from "next/server";
import { runDailyJob } from "@/lib/jobs/daily";
import { parseSteps } from "@/lib/jobs/steps";
import { jobGuard } from "@/lib/jobs/guard";

/**
 * POST /api/jobs/daily[?dry=1][&steps=payouts,affiliate,monitor]
 * The daily job, called by an external scheduler with the header "Authorization: Bearer <JOB_SECRET>".
 * Payouts are released in small batches (a request must finish in about 25 s). If the answer says
 * "morePayouts": true, the scheduler must call again with steps=payouts until it is false.
 * Safe to call repeatedly: released payouts are never sent twice. Money amounts are not returned per vendor.
 */
export async function POST(req: Request) {
  const denied = jobGuard(req);
  if (denied) return denied;

  const url = new URL(req.url);
  const dry = ["1", "true"].includes(url.searchParams.get("dry") ?? "");
  try {
    const r = await runDailyJob({ dry, bounded: true, steps: parseSteps(url.searchParams.get("steps")) });
    return NextResponse.json({
      ok: !(r.payouts && r.payouts.failed.length > 0),
      dry: r.dry,
      morePayouts: r.morePayouts,
      payouts: r.payouts && {
        released: r.payouts.released,
        releasedCents: r.payouts.releasedCents,
        skippedNoAccount: r.payouts.skippedNoAccount,
        failed: r.payouts.failed,
      },
      affiliatePayable: r.affiliatePayable,
      monitoringReport: r.monitoringReport === undefined ? undefined : r.monitoringReport !== null,
    });
  } catch (err) {
    console.error("Daily job failed", err);
    return NextResponse.json({ ok: false, error: "Daily job failed." }, { status: 500 });
  }
}
