"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Magic link landing page. The link only shows a button; logging in happens when
 * the user clicks it. This stops email scanners that pre-open links from using up the code.
 */
function VerifyInner() {
  const params = useSearchParams();
  const email = params.get("email") ?? "";
  const code = params.get("code") ?? "";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** Sends the email + code from the link to the server. */
  async function confirm() {
    setBusy(true);
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    if (res.ok) {
      window.location.href = "/";
      return;
    }
    setBusy(false);
    const json = await res.json().catch(() => ({}));
    setError(json.error ?? "Something went wrong.");
  }

  return (
    <section className="mx-auto max-w-sm px-4 py-16 text-center">
      <h1 className="mb-4 text-2xl font-bold">Confirm login</h1>
      <p className="mb-6 text-gray-600">Log in as <b>{email}</b></p>
      <button onClick={confirm} disabled={busy || !email || !code}
        className="w-full rounded bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
        Log in
      </button>
      {error && <p className="mt-4 text-sm text-red-600">{error} <a href="/login" className="underline">Request a new code</a></p>}
    </section>
  );
}

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyInner />
    </Suspense>
  );
}
