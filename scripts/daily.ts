// The daily job. Run it once a day from cron (see DEPLOY.md), or by hand:
//   npm run daily             do everything
//   npm run daily -- --dry    show what would happen, change nothing, send nothing
// It (1) releases due vendor payouts, (2) marks affiliate earnings payable after the
// refund window, (3) emails admins the list of deals in the monitoring window.
import { db } from "@/lib/db";
import { markAffiliateEarningsPayable } from "@/lib/jobs/affiliate";
import { sendMonitoringReport } from "@/lib/jobs/monitor";
import { releaseDuePayouts } from "@/lib/payouts/release";

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

async function main() {
  const dry = process.argv.includes("--dry");
  console.log(`[${new Date().toISOString()}] Daily job${dry ? " (DRY RUN: nothing is changed or sent)" : ""}`);

  const payouts = await releaseDuePayouts({ dry });
  console.log(`Payouts: ${dry ? "would release" : "released"} ${payouts.released} (${dollars(payouts.releasedCents)}), ` +
    `skipped ${payouts.skippedNoAccount} (vendor has no payout account), failed ${payouts.failed.length}`);
  for (const f of payouts.failed) console.log(`  FAILED ${f.payoutId}: ${f.error}`);

  const payable = await markAffiliateEarningsPayable({ dry });
  console.log(`Affiliate earnings: ${dry ? "would mark" : "marked"} ${payable} as payable`);

  const report = await sendMonitoringReport({ dry });
  console.log(report ? `Monitoring report ${dry ? "(not sent)" : "sent"}:\n${report}` : "Monitoring: no deals in the window");

  if (payouts.failed.length > 0) process.exitCode = 1; // so cron monitoring can notice
}

main().finally(() => db.$disconnect());
