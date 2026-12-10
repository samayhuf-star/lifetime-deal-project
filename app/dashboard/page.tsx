import { redirect } from "next/navigation";
import RefundButton from "@/components/RefundButton";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

/** Buyer dashboard: my purchases with license codes, credit top-ups, refund requests. */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { paid } = await searchParams;

  const [orders, topups] = await Promise.all([
    db.order.findMany({
      where: { buyerId: user.id, creditTopup: null }, // credit top-ups are listed in their own section
      orderBy: { createdAt: "desc" },
      include: { deal: { select: { title: true, slug: true } }, licenseCodes: true },
    }),
    db.creditTopup.findMany({
      where: { buyerId: user.id },
      orderBy: { createdAt: "desc" },
      include: { deal: { select: { title: true } }, order: { select: { id: true, status: true, refundableUntil: true } } },
    }),
  ]);

  // Which orders (including top-up orders) already have a refund request?
  const requests = await db.auditLog.findMany({
    where: {
      action: "REFUND_REQUESTED", entity: "Order",
      entityId: { in: [...orders.map((o) => o.id), ...topups.flatMap((t) => (t.orderId ? [t.orderId] : []))] },
    },
    select: { entityId: true },
  });
  const requested = new Set(requests.map((r) => r.entityId));
  const now = new Date();

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">My purchases</h1>

      {paid && (
        <p className="mb-6 rounded bg-green-50 p-3 text-green-800">
          Payment received. Your codes appear below within a few seconds. Refresh if the order is not there yet.
        </p>
      )}

      {orders.length === 0 ? (
        <p className="text-gray-500">No purchases yet.</p>
      ) : (
        <ul className="space-y-4">
          {orders.map((o) => (
            <li key={o.id} className="rounded border border-gray-200 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <a href={`/deals/${o.deal.slug}`} className="text-lg font-semibold hover:underline">{o.deal.title}</a>
                <span className="text-sm text-gray-500">
                  {o.createdAt.toLocaleDateString()} · × {o.quantity} · {formatPrice(o.amountPaid)} · {o.status}
                </span>
              </div>
              <div className="mt-2 text-sm">
                <p className="font-medium">License codes</p>
                {o.licenseCodes.length === 0 ? (
                  <p className="text-gray-500">Codes are being prepared.</p>
                ) : (
                  <ul className="mt-1 space-y-1 font-mono">
                    {o.licenseCodes.map((c) => <li key={c.id}>{c.code}</li>)}
                  </ul>
                )}
              </div>
              {o.status === "PAID" && o.refundableUntil > now && (
                <div className="mt-3 flex items-center gap-3 text-sm text-gray-600">
                  {requested.has(o.id) ? (
                    <span className="font-medium text-amber-700">Refund requested</span>
                  ) : (
                    <RefundButton orderId={o.id} />
                  )}
                  <span>Refundable until {o.refundableUntil.toLocaleDateString()}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-3 mt-10 text-2xl font-bold">Credit top-ups</h2>
      {topups.length === 0 ? (
        <p className="text-gray-500">No credit top-ups yet.</p>
      ) : (
        <ul className="space-y-2">
          {topups.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span>
                {t.createdAt.toLocaleDateString()} · {t.deal.title} · {t.credits.toLocaleString()} credits · {formatPrice(t.amount)}
                {t.order && t.order.status !== "PAID" ? ` · ${t.order.status}` : ""}
              </span>
              {t.order && t.order.status === "PAID" && t.order.refundableUntil > now && (
                requested.has(t.order.id)
                  ? <span className="font-medium text-amber-700">Refund requested</span>
                  : <RefundButton orderId={t.order.id} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
