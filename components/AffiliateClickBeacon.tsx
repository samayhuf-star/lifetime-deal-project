"use client";

import { useEffect } from "react";

/**
 * Counts an affiliate click once. The middleware leaves a short-lived "ref_click" cookie only when
 * a visitor arrives with a NEW ?ref= code. This component sends that code to /api/affiliate/click
 * and removes the cookie, so a reload does not count again. Renders nothing.
 */
export default function AffiliateClickBeacon() {
  useEffect(() => {
    const match = document.cookie.split("; ").find((c) => c.startsWith("ref_click="));
    if (!match) return;
    const code = decodeURIComponent(match.slice("ref_click=".length));
    document.cookie = "ref_click=; Max-Age=0; path=/";
    void fetch("/api/affiliate/click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);
  return null;
}
