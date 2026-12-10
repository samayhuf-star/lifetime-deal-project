import Link from "next/link";
import { notFound } from "next/navigation";
import { approveAction, holdAction, noteAction } from "@/app/admin/actions";
import Flash, { ui } from "@/components/admin/Flash";
import { BUSINESS } from "@/config/business";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";

type Report = {
  score?: number;
  breakdown?: Record<string, number>;
  hardFails?: string[];
  manualFlags?: string[];
  domain?: { ageDays: number | null; registeredAt: string | null; status: string; note?: string };
  website?: Record<string, unknown>;
  demo?: Record<string, unknown>;
  ai?: { ok: boolean; summary?: string; redFlags?: string[]; error?: string };
  error?: string;
};

/** One application: details, the AI report (admins only), and the decision buttons. */
export default async function ApplicationPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const flash = await searchParams;
  const app = await db.application.findUnique({
    where: { id },
    include: { vendor: { include: { user: { select: { email: true } } } }, deal: { select: { id: true } } },
  });
  if (!app) notFound();
  const report = (app.aiReport ?? null) as Report | null;

  const canDecide = app.status === "MANUAL_REVIEW" || app.status === "ON_HOLD";
  const canHold = ["SUBMITTED", "AI_CHECKING", "MANUAL_REVIEW"].includes(app.status);
  const earliest = new Date(app.submittedAt.getTime() + BUSINESS.REVIEW_MIN_HOURS * 3_600_000);

  return (
    <div className="space-y-8">
      <Flash {...flash} />
      <div>
        <h1 className="text-2xl font-bold">{app.productName}{app.isMobileApp ? " (mobile app)" : ""}</h1>
        <p className="text-sm text-gray-500">
          Status {app.status} · submitted {app.submittedAt.toLocaleString()} · earliest publish {earliest.toLocaleString()} ·{" "}
          <Link className="text-indigo-600 hover:underline" href={`/admin/vendors/${app.vendorId}`}>{app.vendor.companyName}</Link> ({app.vendor.user.email})
          {app.deal && <> · <Link className="text-indigo-600 hover:underline" href={`/admin/deals/${app.deal.id}`}>Open deal</Link></>}
        </p>
      </div>

      <section className={`${ui.box} space-y-1 text-sm`}>
        <h2 className="mb-2 font-bold">Application</h2>
        <p><b>Website:</b> {app.productUrl}</p>
        <p><b>Category:</b> {app.category}</p>
        <p><b>Description:</b> {app.description}</p>
        <p><b>Pricing:</b> {app.pricing}</p>
        <p><b>Access:</b> {app.codesOrIntegration}</p>
        <p><b>Demo login:</b> {app.demoLogin ?? "–"}</p>
        {app.isMobileApp && <p><b>Stores:</b> {app.appStoreUrl ?? "–"} / {app.playStoreUrl ?? "–"} · <b>Sales:</b> {app.appSalesCount}</p>}
        <p><b>Vendor previous launches:</b> {app.vendor.previousLaunchesCount}</p>
        <p className="whitespace-pre-wrap"><b>Admin notes (vendor):</b> {app.vendor.notes ?? "–"}</p>
      </section>

      <section className={`${ui.box} space-y-2 text-sm`}>
        <h2 className="font-bold">AI report (internal, vendors never see this)</h2>
        {!report ? <p className="text-gray-500">No report yet.</p> : (
          <>
            {report.error && <p className="text-red-700">Checks crashed: {report.error}</p>}
            <p className="text-lg"><b>Score: {app.aiScore ?? "–"}</b> / 100 (pass mark {BUSINESS.AI_PASS_SCORE})</p>
            {report.hardFails && report.hardFails.length > 0 && <ul className="list-disc pl-5 text-red-700">{report.hardFails.map((h) => <li key={h}>{h}</li>)}</ul>}
            {report.manualFlags && <><b>Check manually:</b><ul className="list-disc pl-5">{report.manualFlags.map((m) => <li key={m}>{m}</li>)}</ul></>}
            {report.domain && <p><b>Domain:</b> {report.domain.status}, {report.domain.ageDays ?? "?"} days old (registered {report.domain.registeredAt ?? "unknown"}) {report.domain.note}</p>}
            {report.ai && <p><b>AI review:</b> {report.ai.ok ? report.ai.summary : `unavailable (${report.ai.error})`}</p>}
            {report.breakdown && <p className="text-gray-600">{Object.entries(report.breakdown).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>}
            <details><summary className="cursor-pointer text-gray-500">Full report (JSON)</summary><pre className="mt-2 overflow-auto rounded bg-gray-50 p-3 text-xs">{JSON.stringify(report, null, 2)}</pre></details>
          </>
        )}
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <form action={noteAction} className={`${ui.box} space-y-2`}>
          <h2 className="font-bold">Add note (saved on the vendor, admin only)</h2>
          <input type="hidden" name="applicationId" value={app.id} />
          <textarea name="note" rows={3} required className={ui.input} />
          <button className={ui.secondary}>Add note</button>
        </form>
        {canHold && (
          <form action={holdAction} className={`${ui.box} space-y-2`}>
            <h2 className="font-bold">Put on hold</h2>
            <p className="text-sm text-gray-600">The vendor gets a polite "we'll get back to you" email.</p>
            <input type="hidden" name="applicationId" value={app.id} />
            <button className={ui.secondary}>Put on hold</button>
          </form>
        )}
      </section>

      {canDecide && !app.deal && (
        <form action={approveAction} className={`${ui.box} space-y-3`}>
          <h2 className="font-bold">Approve: create the deal (as a draft)</h2>
          <input type="hidden" name="applicationId" value={app.id} />
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">Title<input name="title" defaultValue={app.productName} required className={ui.input} /></label>
            <label className="text-sm">Category<input name="category" defaultValue={app.category} required className={ui.input} /></label>
            <label className="text-sm">Price (max ${BUSINESS.MAX_DEAL_PRICE.toFixed(2)}{app.isMobileApp ? `, mobile must be exactly $${BUSINESS.MOBILE_APP_DEAL_PRICE.toFixed(2)}` : ""})
              <input name="price" defaultValue={app.isMobileApp ? BUSINESS.MOBILE_APP_DEAL_PRICE : ""} required inputMode="decimal" className={ui.input} /></label>
            <label className="text-sm">Original price<input name="originalPrice" required inputMode="decimal" className={ui.input} /></label>
          </div>
          <label className="block text-sm">Features (one per line)<textarea name="features" rows={4} required className={ui.input} /></label>
          <label className="block text-sm">Image addresses, https only (optional, one per line)<textarea name="images" rows={2} className={ui.input} /></label>
          <div className="flex items-center gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="includesAiCredits" /> AI tool with included credits</label>
            <label>Credits included <input name="creditsIncluded" inputMode="numeric" className="w-32 rounded border border-gray-300 px-2 py-1" /></label>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-gray-600">Optional top-up pack (AI deals):</span>
            <label>Credits <input name="topupCredits" inputMode="numeric" className="w-28 rounded border border-gray-300 px-2 py-1" /></label>
            <label>Price $ <input name="topupPrice" inputMode="decimal" className="w-24 rounded border border-gray-300 px-2 py-1" /></label>
          </div>
          <button className={ui.primary}>Approve and create draft deal</button>
        </form>
      )}
    </div>
  );
}
