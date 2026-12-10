"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** "Request refund" button for one order. */
export default function RefundButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Sends the request, then reloads the page data. */
  async function request() {
    if (!confirm("Request a refund for this order?")) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${orderId}/refund-request`, { method: "POST" });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error ?? "Something went wrong.");
  }

  return (
    <span>
      <button onClick={request} disabled={busy} className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50 disabled:opacity-50">
        Request refund
      </button>
      {error && <span className="ml-2 text-sm text-red-600">{error}</span>}
    </span>
  );
}
