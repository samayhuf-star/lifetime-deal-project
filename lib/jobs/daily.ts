import { BUSINESS } from "@/config/business";
import { markAffiliateEarningsPayable } from "@/lib/jobs/affiliate";
import { ALL_DAILY_STEPS, type DailyStep } from "@/lib/jobs/steps";
import { sendMonitoringReport } from "@/lib/jobs/monitor";
import { releaseDuePayouts, type ReleaseSummary } from "@/lib/payouts/release";

export type DailyResult = {
  dry: boolean;
  payouts?: ReleaseSummary;
  affiliatePayable?: number;
  monitoringReport?: string | null;
  /** True when more payouts are due: call again (with steps=payouts) until it is false. */
  morePayouts: boolean;
};

/**
 * The daily job: (1) release due vendor payouts, (2) mark affiliate earnings payable after the
 * refund window, (3) email admins the monitoring report. Shared by scripts/daily.ts and the HTTP route.
 * With `bounded` (HTTP) payouts run in small batches inside a time budget; the caller repeats
 * with steps=payouts while morePayouts is true. Every step is safe to repeat except that the
 * monitoring email is sent each time its step runs, so leave "monitor" out of repeat calls.
 */
export async function runDailyJob(opts: { dry: boolean; bounded: boolean; steps?: DailyStep[]; now?: Date }): Promise<DailyResult> {
  const steps = opts.steps ?? ALL_DAILY_STEPS;
  const result: DailyResult = { dry: opts.dry, morePayouts: false };
  if (steps.includes("payouts")) {
    result.payouts = await releaseDuePayouts({
      dry: opts.dry,
      now: opts.now,
      ...(opts.bounded ? { limit: BUSINESS.JOBS.PAYOUTS_PER_CALL, deadline: Date.now() + BUSINESS.JOBS.TIME_BUDGET_MS } : {}),
    });
    result.morePayouts = result.payouts.more;
  }
  if (steps.includes("affiliate")) result.affiliatePayable = await markAffiliateEarningsPayable({ dry: opts.dry, now: opts.now });
  if (steps.includes("monitor")) result.monitoringReport = await sendMonitoringReport({ dry: opts.dry, now: opts.now });
  return result;
}
