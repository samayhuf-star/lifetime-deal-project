import { redirect } from "next/navigation";
import { BUSINESS } from "@/config/business";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

const label: Record<string, string> = {
  PENDING: "Pending (refund window open)",
  PAYABLE: "Payable",
  CANCELLED: "Cancelled (refunded / charged back)",
  PAID: "Paid",
};

/** Affiliate dashboard (every user is an affiliate): my link, clicks, sales and earnings. */
export default async function AffiliatePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const link = `${appUrl}/?ref=${user.affiliateCode}`;

  const [clicks, salesByStatus, earningsByStatus, earnings] = await Promise.all([
    db.affiliateClick.count({ where: { affiliateUserId: user.id } }),
    db.order.groupBy({ by: ["status"], where: { affiliateUserId: user.id }, _count: { _all: true } }),
    db.affiliateEarning.groupBy({ by: ["status"], where: { affiliateUserId: user.id }, _sum: { amount: true } }),
    db.affiliateEarning.findMany({
      where: { affiliateUserId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { order: { select: { refundableUntil: true, createdAt: true, deal: { select: { title: true } } } } },
    }),
  ]);

  const sales = salesByStatus.reduce((n, r) => n + r._count._all, 0);
  const paidSales = salesByStatus.find((r) => r.status === "PAID")?._count._all ?? 0;
  const sum = (status: string) => Number(earningsByStatus.find((r) => r.status === status)?._sum.amount ?? 0);
  const card = "rounded border border-gray-200 p-4";

  return (
    <section className="mx-auto max-w-4xl space-y-8 px-4 py-10">
      <h1 className="text-3xl font-bold">Affiliate dashboard</h1>

      <div className={card}>
        <p className="mb-1 text-sm text-gray-600">Your link. You earn {Math.round(BUSINESS.AFFILIATE_SHARE * 100)}% of the sale price on every purchase made through it within {BUSINESS.AFFILIATE_COOKIE_DAYS} days of the click.</p>
        <p className="break-all rounded bg-gray-50 p-2 font-mono text-sm">{link}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className={card}><p className="text-2xl font-bold">{clicks}</p><p className="text-sm text-gray-600">Clicks</p></div>
        <div className={card}><p className="text-2xl font-bold">{sales}</p><p className="text-sm text-gray-600">Sales ({paidSales} still paid)</p></div>
        <div className={card}><p className="text-2xl font-bold">{formatPrice(sum("PENDING"))}</p><p className="text-sm text-gray-600">Pending</p></div>
        <div className={card}><p className="text-2xl font-bold">{formatPrice(sum("PAYABLE") + sum("PAID"))}</p><p className="text-sm text-gray-600">Payable</p></div>
      </div>
      <p className="-mt-4 text-xs text-gray-500">
        Earnings become payable after the buyer's {BUSINESS.BUYER_REFUND_DAYS}-day refund window ends. If the buyer is refunded or charges back, the earning is cancelled.
      </p>

      <div>
        <h2 className="mb-3 text-xl font-bold">Earnings</h2>
        {earnings.length === 0 ? <p className="text-gray-500">No sales yet.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-b text-gray-500"><tr><th className="py-2">Deal</th><th>Sale date</th><th className="text-right">Amount</th><th>Status</th><th>Payable from</th></tr></thead>
            <tbody>
              {earnings.map((e) => (
                <tr key={e.id} className="border-b">
                  <td className="py-2">{e.order.deal.title}</td>
                  <td>{e.order.createdAt.toLocaleDateString()}</td>
                  <td className="text-right font-mono">{formatPrice(e.amount)}</td>
                  <td>{label[e.status] ?? e.status}</td>
                  <td>{e.order.refundableUntil.toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
