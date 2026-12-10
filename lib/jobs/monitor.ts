import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";

/**
 * Emails every admin the list of deals still inside their post-launch monitoring window
 * (LIVE and monitorUntil in the future): days left, sales, refunds and chargebacks so far.
 * Sends nothing if no deal is being monitored. Returns the report text (or null), for logging.
 */
export async function sendMonitoringReport(opts: { dry: boolean; now?: Date }): Promise<string | null> {
  const now = opts.now ?? new Date();
  const deals = await db.deal.findMany({
    where: { status: "LIVE", monitorUntil: { gt: now } },
    orderBy: { monitorUntil: "asc" },
    include: { vendor: { select: { companyName: true } } },
  });
  if (deals.length === 0) return null;

  const stats = await db.order.groupBy({
    by: ["dealId", "status"],
    where: { dealId: { in: deals.map((d) => d.id) } },
    _count: { _all: true },
  });
  const count = (dealId: string, status: string) => stats.find((s) => s.dealId === dealId && s.status === status)?._count._all ?? 0;

  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const lines = deals.map((d) => {
    const daysLeft = Math.ceil((d.monitorUntil!.getTime() - now.getTime()) / 86_400_000);
    return `- ${d.title} (${d.vendor.companyName}): ${daysLeft} day(s) left · paid ${count(d.id, "PAID")}, refunded ${count(d.id, "REFUNDED")}, chargebacks ${count(d.id, "CHARGEBACK")}\n  ${appUrl}/admin/deals/${d.id}`;
  });
  const body = `Deals still in the post-launch monitoring window:\n\n${lines.join("\n")}\n\nIf a deal's software is broken, remove it from its admin page (reason: broken software).`;

  if (!opts.dry) {
    const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { email: true } });
    for (const a of admins) {
      try {
        await sendEmail(a.email, `Monitoring: ${deals.length} deal(s) in the first-days window`, body);
      } catch (err) {
        console.error("Monitoring email failed for", a.email, err);
      }
    }
  }
  return body;
}
