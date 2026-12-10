import Link from "next/link";
import { notFound } from "next/navigation";
import { blacklistAction } from "@/app/admin/actions";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Flash, { ui } from "@/components/admin/Flash";
import { vendorStats } from "@/lib/admin/vendors";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

/** Vendor page: track record, deals, refund/chargeback rate, blacklist button. */
export default async function VendorPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const flash = await searchParams;
  const vendor = await db.vendor.findUnique({
    where: { id },
    include: { user: { select: { email: true } }, deals: { orderBy: { createdAt: "desc" } }, applications: { select: { id: true, status: true } } },
  });
  if (!vendor) notFound();
  const stats = await vendorStats(id);

  return (
    <div className="space-y-6">
      <Flash {...flash} />
      <div>
        <h1 className="text-2xl font-bold">{vendor.companyName} <span className="text-base font-normal text-gray-500">({vendor.status})</span></h1>
        <p className="text-sm text-gray-500">{vendor.user.email} · {vendor.website} · {vendor.country} · previous launches {vendor.previousLaunchesCount}</p>
      </div>

      <section className={`${ui.box} grid gap-4 text-sm sm:grid-cols-4`}>
        <p><b>{stats.totalOrders}</b><br />orders</p>
        <p><b>{stats.refunded}</b> ({stats.refundRate.toFixed(1)}%)<br />refunded</p>
        <p><b>{stats.chargebacks}</b> ({stats.chargebackRate.toFixed(1)}%)<br />chargebacks</p>
        <p><b>{formatPrice(stats.heldCents / 100)}</b><br />held payouts</p>
      </section>

      <section>
        <h2 className="mb-2 font-bold">Deals</h2>
        <ul className="space-y-1 text-sm">
          {vendor.deals.map((d) => (
            <li key={d.id}><Link href={`/admin/deals/${d.id}`} className="text-indigo-600 hover:underline">{d.title}</Link> · {d.status} · {formatPrice(d.price)}</li>
          ))}
          {vendor.deals.length === 0 && <li className="text-gray-500">No deals.</li>}
        </ul>
        <p className="mt-3 text-sm">
          Applications:{" "}
          {vendor.applications.map((a) => <Link key={a.id} href={`/admin/applications/${a.id}`} className="mr-2 text-indigo-600 hover:underline">{a.status}</Link>)}
        </p>
      </section>

      <section className={ui.box}>
        <h2 className="mb-1 font-bold">Admin notes</h2>
        <p className="whitespace-pre-wrap text-sm">{vendor.notes ?? "–"}</p>
      </section>

      {vendor.status === "ACTIVE" && (
        <form action={blacklistAction} className={`${ui.box} space-y-2`}>
          <h2 className="font-bold">Blacklist vendor</h2>
          <p className="text-sm text-gray-600">All their deals are removed and all held payouts ({formatPrice(stats.heldCents / 100)}) are forfeited.</p>
          <input type="hidden" name="vendorId" value={vendor.id} />
          <input name="reason" required placeholder="Reason" className={ui.input} />
          <ConfirmButton className={ui.danger} message="Blacklist this vendor? Deals are removed and held money is forfeited. This cannot be undone.">
            Blacklist
          </ConfirmButton>
        </form>
      )}
    </div>
  );
}
