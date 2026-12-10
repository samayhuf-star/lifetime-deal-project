"use client";

import { useState } from "react";

/** Login page: step 1 enter email, step 2 enter the 6-digit code. */
export default function LoginPage() {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** Sends a POST request and returns an error message (or "" on success). */
  async function post(url: string, data: object): Promise<string> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) return "";
    const json = await res.json().catch(() => ({}));
    return json.error ?? "Something went wrong.";
  }

  /** Asks the server to email a code. */
  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const err = await post("/api/auth/request", { email });
    setBusy(false);
    setError(err);
    if (!err) setStep("code");
  }

  /** Sends the typed code; on success reloads to the home page, logged in. */
  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const err = await post("/api/auth/verify", { email, code });
    setBusy(false);
    setError(err);
    if (!err) window.location.href = "/";
  }

  const input = "w-full rounded border border-gray-300 px-3 py-2";
  const button = "w-full rounded bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50";

  return (
    <section className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-bold">Log in or sign up</h1>

      {step === "email" ? (
        <form onSubmit={requestCode} className="space-y-4">
          <input type="email" required placeholder="you@example.com" value={email}
            onChange={(e) => setEmail(e.target.value)} className={input} />
          <button disabled={busy} className={button}>Email me a code</button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="space-y-4">
          <p className="text-sm text-gray-600">
            We sent a 6-digit code to <b>{email}</b>. You can also click the link in the email.
          </p>
          <input inputMode="numeric" pattern="\d{6}" maxLength={6} required placeholder="123456"
            value={code} onChange={(e) => setCode(e.target.value)} className={input} />
          <button disabled={busy} className={button}>Log in</button>
          <button type="button" onClick={() => { setStep("email"); setCode(""); setError(""); }}
            className="w-full text-sm text-gray-600 underline">Use a different email</button>
        </form>
      )}

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
    </section>
  );
}
