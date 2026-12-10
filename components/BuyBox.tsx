"use client";

import { useState } from "react";

/** Quantity selector, coupon field and Buy button for a deal page. */
export default function BuyBox({ dealId, available }: { dealId: string; available: number }) {
  const [quantity, setQuantity] = useState(1);
  const [couponCode, setCouponCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (available === 0) {
    return <p className="rounded bg-gray-100 p-3 text-center font-medium text-gray-600">Sold out</p>;
  }

  /** Asks the server for a payment page, then sends the browser there. */
  async function buy() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealId, quantity, couponCode }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.href = "/login";
      return;
    }
    if (!res.ok) {
      setBusy(false);
      setError(json.error ?? "Something went wrong.");
      return;
    }
    window.location.href = json.url;
  }

  const input = "w-full rounded border border-gray-300 px-3 py-2";
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        Quantity (buy more to stack codes)
        <input type="number" min={1} max={available} value={quantity}
          onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))} className={input} />
      </label>
      <label className="block text-sm">
        Coupon code
        <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Optional" className={input} />
      </label>
      <button onClick={buy} disabled={busy}
        className="w-full rounded bg-indigo-600 px-4 py-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
        {busy ? "Please wait…" : "Buy now"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
