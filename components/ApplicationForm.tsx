"use client";

import Link from "next/link";
import { useState } from "react";

type Props = {
  needsVendor: boolean; // true on the user's first application
  minSales: number;
  reviewMinHours: number;
  reviewMaxHours: number;
};

const inputClass = "w-full rounded border border-gray-300 px-3 py-2";

/**
 * A label + input + error message block.
 * Defined OUTSIDE the form component on purpose: if it were defined inside,
 * React would rebuild the inputs on every keystroke and the cursor would jump out.
 */
function Row({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      {children}
      {error && <span className="text-sm text-red-600">{error}</span>}
    </label>
  );
}

/** The vendor application form. After sending, it shows only a "received" message. */
export default function ApplicationForm({ needsVendor, minSales, reviewMinHours, reviewMaxHours }: Props) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [isMobileApp, setIsMobileApp] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  /** Returns props to wire an input to the values state. */
  const field = (name: string) => ({
    name,
    value: values[name] ?? "",
    className: inputClass,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [name]: e.target.value })),
  });

  /** Sends the application to the server. */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setFormError("");
    const res = await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, isMobileApp }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 401) { window.location.href = "/login"; return; }
    if (res.ok) { setDone(true); return; }
    if (json.errors) setErrors(json.errors);
    else setFormError(json.error ?? "Something went wrong.");
  }

  if (done) {
    return (
      <div className="rounded bg-green-50 p-6 text-green-900">
        <p className="text-lg font-semibold">Received — review takes {reviewMinHours}–{reviewMaxHours} hours.</p>
        <p className="mt-2">
          You can follow the status on <Link href="/sell/applications" className="underline">your applications page</Link>.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {needsVendor && (
        <fieldset className="space-y-4 rounded border border-gray-200 p-4">
          <legend className="px-2 text-sm font-semibold">About your company</legend>
          <Row label="Company name" error={errors.companyName}><input {...field("companyName")} /></Row>
          <Row label="Company website" error={errors.website}><input {...field("website")} placeholder="https://" /></Row>
          <Row label="Country" error={errors.country}><input {...field("country")} /></Row>
          <Row label="Lifetime-deal launches you have done before" hint="Enter 0 if this is your first." error={errors.previousLaunchesCount}>
            <input {...field("previousLaunchesCount")} inputMode="numeric" />
          </Row>
        </fieldset>
      )}

      <fieldset className="space-y-4 rounded border border-gray-200 p-4">
        <legend className="px-2 text-sm font-semibold">About your product</legend>
        <Row label="Product name" error={errors.productName}><input {...field("productName")} /></Row>
        <Row label="Product website" error={errors.productUrl}><input {...field("productUrl")} placeholder="https://" /></Row>
        <Row label="Category" hint="For example: Email Marketing, SEO, AI Tools." error={errors.category}>
          <input {...field("category")} />
        </Row>
        <Row label="Description" error={errors.description}
          hint="What it does and who it is for. Be honest and specific. If it is an AI tool, say how many usage credits buyers get.">
          <textarea {...field("description")} rows={6} />
        </Row>
        <Row label="Your current regular pricing" error={errors.pricing}><textarea {...field("pricing")} rows={3} /></Row>
        <Row label="How will buyers get access?" hint="License codes you upload, or an integration with us." error={errors.codesOrIntegration}>
          <textarea {...field("codesOrIntegration")} rows={3} />
        </Row>
        <Row label="Demo login (optional)" hint="A login page link and test account so we can look inside." error={errors.demoLogin}>
          <textarea {...field("demoLogin")} rows={2} />
        </Row>
      </fieldset>

      <fieldset className="space-y-4 rounded border border-gray-200 p-4">
        <legend className="px-2 text-sm font-semibold">Mobile app?</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isMobileApp} onChange={(e) => setIsMobileApp(e.target.checked)} />
          This is a mobile app already live on the App Store or Google Play
        </label>
        {isMobileApp && (
          <>
            <Row label="App Store link" error={errors.appStoreUrl}><input {...field("appStoreUrl")} placeholder="https://apps.apple.com/…" /></Row>
            <Row label="Google Play link" error={errors.playStoreUrl}><input {...field("playStoreUrl")} placeholder="https://play.google.com/…" /></Row>
            <Row label="Sales so far" hint={`At least ${minSales} sales are needed.`} error={errors.appSalesCount}>
              <input {...field("appSalesCount")} inputMode="numeric" />
            </Row>
          </>
        )}
      </fieldset>

      {formError && <p className="text-sm text-red-600">{formError}</p>}
      <button disabled={busy} className="rounded bg-indigo-600 px-6 py-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
        {busy ? "Sending…" : "Submit application"}
      </button>
    </form>
  );
}
