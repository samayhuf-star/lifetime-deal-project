import Link from "next/link";
import Flash from "@/components/admin/Flash";
import { BUSINESS } from "@/config/business";
import { requireVendor } from "@/lib/auth/vendor";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";
import { toCents } from "@/lib/orders/reverse";
import { payoutStatusLabel, summarizePayouts, type PayoutStatusName } from "@/lib/vendor/payouts";

const PAGE_SIZE = 50;
const dollars = (cents: number) => formatPrice(cents / 100);

/**
 * Vendor dashboard: sales, the vendor's share, and the full payout table.
 * Every number about money comes from the Payout table: the cards are the SUM of the
 * same rows the table lists (totals use the whole table, the list is paged).
 */
export default async function VendorDashboardPage({ searchParams }: { searchParams: Promise<{ page?: string; ok?: string; error?: string }> }) {
  const { vendor } = await requireVendor();
  const query = await searchParams;
  const page = Math.max(1, Number(query.page) || 1);

  // Recent paid credit top-ups: the vendor must add these credits for the buyer.
  const topups = await db.creditTopup.findMany({
    where: { deal: { vendorId: vendor.id }, order: { status: "PAID" } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { buyer: { select: { email: true } }, deal: { select: { title: true } } },
  });

  const [byStatus, rowCount, rows, nextDue, orderStats, deals] = await Promise.all([
    db.payout.groupBy({ by: ["status"], where: { vendorId: vendor.id }, _sum: { amount: true } }),
    db.payout.count({ where: { vendorId: vendor.id } }),
    db.payout.findMany({
      where: { vendorId: vendor.id },
      orderBy: [{ dueDate: "desc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { order: { select: { createdAt: true, deal: { select: { title: true } } } } },
    }),
    db.payout.findFirst({ where: { vendorId: vendor.id, status: "HELD" }, orderBy: { dueDate: "asc" }, select: { dueDate: true } }),
    db.order.groupBy({ by: ["status"], where: { deal: { vendorId: vendor.id }, creditTopup: null }, _count: { _all: true }, _sum: { quantity: true } }),
    db.deal.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: "desc" } }),
  ]);

  const dealIds = deals.map((d) => d.id);
  const [soldByDeal, freeByDeal] = await Promise.all([
    db.order.groupBy({ by: ["dealId"], where: { dealId: { in: dealIds }, status: "PAID", creditTopup: null }, _sum: { quantity: true } }),
    db.licenseCode.groupBy({ by: ["dealId"], where: { dealId: { in: dealIds }, assignedToOrderId: null }, _count: { _all: true } }),
  ]);
  const sold = new Map(soldByDeal.map((r) => [r.dealId, r._sum.quantity ?? 0]));
  const free = new Map(freeByDeal.map((r) => [r.dealId, r._count._all]));

  const totals = summarizePayouts(byStatus.map((r) => ({ status: r.status as PayoutStatusName, amountCents: toCents(r._sum.amount ?? 0) })));
  const orders = (s: string) => orderStats.find((o) => o.status === s);
  const pages = Math.max(1, Math.ceil(rowCount / PAGE_SIZE));
  const sharePct = Math.round(BUSINESS.VENDOR_SHARE * 100);

  const card = "rounded border border-gray-200 p-4";
  return (
    <section className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <div>
        <h1 className="text-3xl font-bold">Vendor dashboard</h1>
        <p className="text-sm text-gray-500">
          {vendor.companyName} · <Link href="/sell/applications" className="text-indigo-600 hover:underline">Your applications</Link>
          {vendor.status === "BLACKLISTED" && <span className="ml-2 font-medium text-red-700">Your account is closed. You can still see your payout history.</span>}
        </p>
      </div>

      <Flash ok={query.ok} error={query.error} />

      <div className={`${card} flex flex-wrap items-center justify-between gap-3 text-sm`}>
        <p>
          <b>Payout account:</b>{" "}
          {vendor.payoutAccountId ? "created. Payouts are sent here when they are due." : "not set up yet. Payouts stay held until you set it up."}
        </p>
        {vendor.status === "ACTIVE" && (
          <form action="/api/vendor/payout-setup" method="POST">
            <button className="rounded bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
              {vendor.payoutAccountId ? "Continue / update payout setup" : "Set up payouts"}
            </button>
          </form>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={card}><p className="text-2xl font-bold">{orders("PAID")?._count._all ?? 0}</p><p className="text-sm text-gray-600">Sales (paid orders)</p></div>
        <div className={card}><p className="text-2xl font-bold">{orders("PAID")?._sum.quantity ?? 0}</p><p className="text-sm text-gray-600">Codes sold</p></div>
        <div className={card}>
          <p className="text-2xl font-bold">{orders("REFUNDED")?._count._all ?? 0} / {orders("CHARGEBACK")?._count._all ?? 0}</p>
          <p className="text-sm text-gray-600">Refunded / charged-back orders</p>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-xl font-bold">Your {sharePct}% share</h2>
        <div className="grid gap-4 sm:grid-cols-5">
          <div className={card}><p className="text-xl font-bold">{dollars(totals.total)}</p><p className="text-sm text-gray-600">Total share of all sales</p></div>
          <div className={card}><p className="text-xl font-bold">{dollars(totals.released)}</p><p className="text-sm text-gray-600">Released (paid to you)</p></div>
          <div className={card}><p className="text-xl font-bold">{dollars(totals.held)}</p><p className="text-sm text-gray-600">Held{nextDue ? ` · next due ${nextDue.dueDate.toLocaleDateString()}` : ""}</p></div>
          <div className={card}><p className="text-xl font-bold">{dollars(totals.deducted)}</p><p className="text-sm text-gray-600">Deducted (refunds, chargebacks, fees)</p></div>
          <div className={card}><p className="text-xl font-bold">{dollars(totals.forfeited)}</p><p className="text-sm text-gray-600">Forfeited</p></div>
        </div>
        <p className="mt-2 text-xs text-gray-500">Released + Held + Deducted + Forfeited = Total. All numbers add up the payout table below.</p>
      </div>

      <div>
        <h2 className="mb-3 text-xl font-bold">Your deals</h2>
        {deals.length === 0 ? <p className="text-gray-500">No deals yet.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-b text-gray-500"><tr><th className="py-2">Deal</th><th>Status</th><th>Price</th><th>Sold</th><th>Codes left</th><th /></tr></thead>
            <tbody>
              {deals.map((d) => (
                <tr key={d.id} className="border-b">
                  <td className="py-2 font-medium">{d.title}</td>
                  <td>{d.status}</td>
                  <td>{formatPrice(d.price)}</td>
                  <td>{sold.get(d.id) ?? 0}</td>
                  <td className={(free.get(d.id) ?? 0) < 5 ? "font-medium text-amber-700" : ""}>{free.get(d.id) ?? 0}</td>
                  <td><Link href={`/vendor/deals/${d.id}`} className="text-indigo-600 hover:underline">Manage</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {topups.length > 0 && (
        <div>
          <h2 className="mb-1 text-xl font-bold">Credit top-ups to apply</h2>
          <p className="mb-3 text-sm text-gray-600">Buyers paid for these extra credits. Please add them to their accounts in your product.</p>
          <ul className="space-y-1 text-sm">
            {topups.map((t) => (
              <li key={t.id}>{t.createdAt.toLocaleDateString()} · {t.buyer.email} · {t.deal.title} · <b>{t.credits.toLocaleString()} credits</b></li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h2 className="mb-3 text-xl font-bold">Payout table</h2>
        {rows.length === 0 ? <p className="text-gray-500">No payouts yet. They appear after your first sale.</p> : (
          <>
            <table className="w-full text-left text-sm">
              <thead className="border-b text-gray-500">
                <tr><th className="py-2">Deal</th><th>Sale date</th><th>Due date</th><th className="text-right">Amount</th><th>Status</th><th>Reason</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b">
                    <td className="py-2">{r.order.deal.title}</td>
                    <td>{r.order.createdAt.toLocaleDateString()}</td>
                    <td>{r.dueDate.toLocaleDateString()}</td>
                    <td className="text-right font-mono">{formatPrice(r.amount)}</td>
                    <td>{payoutStatusLabel(r.status)}</td>
                    <td className="text-gray-600">{r.reason ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-sm text-gray-500">
              {rowCount} instalment(s) · page {page} of {pages}
              {page > 1 && <Link className="ml-3 text-indigo-600 hover:underline" href={`/vendor?page=${page - 1}`}>Previous</Link>}
              {page < pages && <Link className="ml-3 text-indigo-600 hover:underline" href={`/vendor?page=${page + 1}`}>Next</Link>}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
