import Link from "next/link";
import { notFound } from "next/navigation";
import { submitEditAction, uploadCodesAction } from "@/app/vendor/actions";
import Flash, { ui } from "@/components/admin/Flash";
import { requireVendor } from "@/lib/auth/vendor";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

const editLabel = { PENDING: "Waiting for approval", APPROVED: "Approved", DECLINED: "Not approved" } as const;

/** One of the vendor's deals: codes left, upload more codes, edit the deal text (needs approval). */
export default async function VendorDealPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { vendor } = await requireVendor();
  const { id } = await params;
  const flash = await searchParams;

  const deal = await db.deal.findFirst({ where: { id, vendorId: vendor.id } });
  if (!deal) notFound();

  const [totalCodes, freeCodes, latestEdit] = await Promise.all([
    db.licenseCode.count({ where: { dealId: id } }),
    db.licenseCode.count({ where: { dealId: id, assignedToOrderId: null } }),
    db.dealEdit.findFirst({ where: { dealId: id }, orderBy: { createdAt: "desc" } }),
  ]);

  const canChange = vendor.status === "ACTIVE" && deal.status !== "REMOVED";
  // Show the waiting edit in the form, otherwise the current live text.
  const draft = latestEdit?.status === "PENDING" ? latestEdit : deal;

  return (
    <section className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <Flash {...flash} />
      <div>
        <Link href="/vendor" className="text-sm text-indigo-600 hover:underline">← Dashboard</Link>
        <h1 className="mt-1 text-2xl font-bold">{deal.title}</h1>
        <p className="text-sm text-gray-500">{deal.status} · {formatPrice(deal.price)}</p>
      </div>

      <div className={`${ui.box} space-y-3`}>
        <h2 className="font-bold">License codes: {freeCodes} left of {totalCodes}</h2>
        {canChange ? (
          <form action={uploadCodesAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="dealId" value={deal.id} />
            <input type="file" name="file" accept=".csv,.txt,text/csv,text/plain" required className="text-sm" />
            <button className={ui.secondary}>Upload more codes (CSV, one code per line)</button>
          </form>
        ) : <p className="text-sm text-gray-500">Uploads are not available for this deal.</p>}
      </div>

      <div className={`${ui.box} space-y-3`}>
        <h2 className="font-bold">Edit deal text</h2>
        <p className="text-sm text-gray-600">Changes are checked by our team before they appear. Your live deal stays the same until then.</p>
        {latestEdit && <p className="text-sm font-medium">Latest change: {editLabel[latestEdit.status]}{latestEdit.status === "DECLINED" && latestEdit.adminNote ? ` (${latestEdit.adminNote})` : ""}</p>}
        {canChange ? (
          <form action={submitEditAction} className="space-y-3">
            <input type="hidden" name="dealId" value={deal.id} />
            <label className="block text-sm">Title<input name="title" defaultValue={draft.title} required className={ui.input} /></label>
            <label className="block text-sm">Features (one per line)
              <textarea name="features" defaultValue={draft.features.join("\n")} rows={6} required className={ui.input} />
            </label>
            <button className={ui.primary}>Send for approval</button>
          </form>
        ) : <p className="text-sm text-gray-500">Editing is not available for this deal.</p>}
      </div>
    </section>
  );
}
