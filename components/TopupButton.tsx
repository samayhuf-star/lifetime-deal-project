"use client";

import { useState } from "react";

/** "Buy N more credits for $X" button. Sends the buyer to the payment page. */
export default function TopupButton({ dealId, label }: { dealId: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Asks the server for a payment page and goes there. */
  async function buy() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/credits/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealId }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      window.location.href = json.url;
      return;
    }
    setBusy(false);
    setError(json.error ?? "Something went wrong.");
  }

  return (
    <div>
      <button onClick={buy} disabled={busy} className="rounded border border-indigo-600 px-4 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50">
        {busy ? "Please wait…" : label}
      </button>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}
