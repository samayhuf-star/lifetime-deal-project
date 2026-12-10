import Link from "next/link";
import { notFound } from "next/navigation";
import { goLiveAction, pauseAction, removeAction, resumeAction, uploadCodesAction } from "@/app/admin/actions";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Flash, { ui } from "@/components/admin/Flash";
import { earliestPublish } from "@/lib/admin/deals";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";

/** One deal: codes, dates, and Go live / Pause / Resume / Remove. */
export default async function AdminDealPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const flash = await searchParams;
  const deal = await db.deal.findUnique({ where: { id }, include: { application: true, vendor: true } });
  if (!deal) notFound();

  const [totalCodes, freeCodes] = await Promise.all([
    db.licenseCode.count({ where: { dealId: id } }),
    db.licenseCode.count({ where: { dealId: id, assignedToOrderId: null } }),
  ]);
  const earliest = earliestPublish(deal.application.submittedAt);
  const tooEarly = Date.now() < earliest.getTime();

  return (
    <div className="space-y-6">
      <Flash {...flash} />
      <div>
        <h1 className="text-2xl font-bold">{deal.title}</h1>
        <p className="text-sm text-gray-500">
          {deal.status} · {formatPrice(deal.price)} (was {formatPrice(deal.originalPrice)}) ·{" "}
          <Link className="text-indigo-600 hover:underline" href={`/admin/vendors/${deal.vendorId}`}>{deal.vendor.companyName}</Link> ·{" "}
          <Link className="text-indigo-600 hover:underline" href={`/admin/applications/${deal.applicationId}`}>Application</Link>
        </p>
        <p className="mt-1 text-sm text-gray-600">
          Live at: {deal.liveAt?.toLocaleString() ?? "–"} · Monitoring until: {deal.monitorUntil?.toLocaleString() ?? "–"} · Exclusive until: {deal.exclusiveUntil?.toLocaleString() ?? "–"}
        </p>
      </div>

      <section className={`${ui.box} space-y-3`}>
        <h2 className="font-bold">License codes: {freeCodes} unused of {totalCodes}</h2>
        <form action={uploadCodesAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="dealId" value={deal.id} />
          <input type="file" name="file" accept=".csv,.txt,text/csv,text/plain" required className="text-sm" />
          <button className={ui.secondary}>Upload codes (CSV, one code per line)</button>
        </form>
      </section>

      <section className={`${ui.box} flex flex-wrap items-center gap-3`}>
        {deal.status === "DRAFT" && (
          <form action={goLiveAction}>
            <input type="hidden" name="dealId" value={deal.id} />
            <button className={ui.primary} disabled={tooEarly || freeCodes === 0}>Go live</button>
            {tooEarly && <span className="ml-3 text-sm text-amber-700">Not before {earliest.toLocaleString()}</span>}
            {!tooEarly && freeCodes === 0 && <span className="ml-3 text-sm text-amber-700">Upload codes first</span>}
          </form>
        )}
        {deal.status === "LIVE" && (
          <form action={pauseAction}><input type="hidden" name="dealId" value={deal.id} /><button className={ui.secondary}>Pause</button></form>
        )}
        {deal.status === "PAUSED" && (
          <form action={resumeAction}><input type="hidden" name="dealId" value={deal.id} /><button className={ui.secondary}>Resume</button></form>
        )}
      </section>

      {deal.status !== "REMOVED" && (
        <form action={removeAction} className={`${ui.box} space-y-2`}>
          <h2 className="font-bold">Remove deal</h2>
          <input type="hidden" name="dealId" value={deal.id} />
          <select name="reason" required defaultValue="" className={ui.input}>
            <option value="" disabled>Choose a reason…</option>
            <option value="BROKEN_SOFTWARE">Broken software (vendor is blacklisted, held money forfeited)</option>
            <option value="EXCLUSIVITY_BREACH">Exclusivity breach (ALL held vendor money forfeited)</option>
            <option value="OTHER">Other (note required)</option>
          </select>
          <input name="note" placeholder="Note" className={ui.input} />
          <ConfirmButton className={ui.danger} message="Remove this deal? Depending on the reason, the vendor may be blacklisted or held money forfeited. This cannot be undone.">
            Remove deal
          </ConfirmButton>
        </form>
      )}
    </div>
  );
}
