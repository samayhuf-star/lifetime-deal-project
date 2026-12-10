import { refundAction } from "@/app/admin/actions";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Flash, { ui } from "@/components/admin/Flash";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

/** Refund requests from buyers that are still waiting (the order is still PAID). */
export default async function RefundsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const flash = await searchParams;
  const requests = await db.auditLog.findMany({
    where: { action: "REFUND_REQUESTED", entity: "Order" },
    orderBy: { createdAt: "asc" },
  });
  const orders = await db.order.findMany({
    where: { id: { in: requests.map((r) => r.entityId) }, status: "PAID" },
    include: { buyer: { select: { email: true } }, deal: { select: { title: true, vendor: { select: { companyName: true } } } } },
  });
  const requestedAt = new Map(requests.map((r) => [r.entityId, r.createdAt]));
  orders.sort((a, b) => (requestedAt.get(a.id)!.getTime() - requestedAt.get(b.id)!.getTime()));

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Refund requests</h1>
      <Flash {...flash} />
      {orders.length === 0 ? <p className="text-gray-500">No pending requests.</p> : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id} className={`${ui.box} flex flex-wrap items-center justify-between gap-3 text-sm`}>
              <div>
                <p className="font-medium">{o.deal.title} × {o.quantity} · {formatPrice(o.amountPaid)}</p>
                <p className="text-gray-500">
                  {o.buyer.email} · vendor {o.deal.vendor.companyName} · requested {requestedAt.get(o.id)!.toLocaleString()} · refundable until {o.refundableUntil.toLocaleDateString()}
                </p>
              </div>
              <form action={refundAction} className="flex items-center gap-2">
                <input type="hidden" name="orderId" value={o.id} />
                <label className="text-gray-600">Extra fee to take from vendor ($)
                  <input name="fee" defaultValue="0" inputMode="decimal" className="ml-2 w-20 rounded border border-gray-300 px-2 py-1" />
                </label>
                <ConfirmButton className={ui.primary} message={`Refund ${formatPrice(o.amountPaid)} to the buyer and reduce the vendor's payouts?`}>
                  Approve refund
                </ConfirmButton>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
