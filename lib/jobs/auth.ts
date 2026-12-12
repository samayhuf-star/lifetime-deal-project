import { createHash, timingSafeEqual } from "node:crypto";

/** SHA-256 of a text, so two values of different length can be compared in constant time. */
function digest(text: string): Buffer {
  return createHash("sha256").update(text).digest();
}

/** Pulls the secret out of "Authorization: Bearer <secret>" or the "x-job-secret" header ("" if none). */
export function readJobSecret(headers: { get(name: string): string | null }): string {
  const auth = headers.get("authorization") ?? "";
  const bearer = /^Bearer (.+)$/i.exec(auth.trim());
  return bearer ? bearer[1] : (headers.get("x-job-secret") ?? "");
}

/**
 * Decides if a job request is allowed.
 * 503 = JOB_SECRET is not set on the server (jobs are switched off, never open to everyone),
 * 401 = the secret is missing or wrong, 200 = allowed. The comparison takes the same time
 * whatever the wrong value looks like.
 */
export function checkJobSecret(headers: { get(name: string): string | null }, expected: string | undefined): 200 | 401 | 503 {
  if (!expected) return 503;
  const given = readJobSecret(headers);
  if (!given) return 401;
  return timingSafeEqual(digest(given), digest(expected)) ? 200 : 401;
}
