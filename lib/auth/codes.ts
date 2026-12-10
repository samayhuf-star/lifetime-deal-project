import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { BUSINESS } from "@/config/business";
import { db } from "@/lib/db";
import { getSecret } from "@/lib/auth/session";

const MINUTE = 60 * 1000;

/** Lowercases and trims an email. Returns null if it does not look like an email. */
export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

/** Hashes a code together with the email, using the secret (so DB leaks are useless). */
function hashCode(email: string, code: string): string {
  return createHmac("sha256", getSecret()).update(`${email}:${code}`).digest("hex");
}

/**
 * Creates a new 6-digit code for an email and stores only its hash.
 * Returns the plain code (to be emailed), or null if the hourly limit is reached.
 */
export async function issueLoginCode(email: string): Promise<string | null> {
  const oneHourAgo = new Date(Date.now() - 60 * MINUTE);
  const recent = await db.loginCode.count({ where: { email, createdAt: { gte: oneHourAgo } } });
  if (recent >= BUSINESS.LOGIN_REQUESTS_PER_HOUR) return null;

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.loginCode.create({
    data: {
      email,
      codeHash: hashCode(email, code),
      expiresAt: new Date(Date.now() + BUSINESS.LOGIN_CODE_EXPIRY_MINUTES * MINUTE),
    },
  });
  return code;
}

/**
 * Checks a code. On success marks it used (single use) and returns the user,
 * creating the user if the email is new. Returns null for any failure.
 * Only the newest unused, unexpired code for the email is accepted.
 */
export async function consumeLoginCode(email: string, code: string) {
  if (!/^\d{6}$/.test(code)) return null;

  const row = await db.loginCode.findFirst({
    where: { email, used: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!row || row.attempts >= BUSINESS.LOGIN_MAX_WRONG_ATTEMPTS) return null;

  const expected = Buffer.from(row.codeHash);
  const given = Buffer.from(hashCode(email, code));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await db.loginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    return null;
  }

  // Atomic "mark used": if two requests race, only one gets count === 1.
  const marked = await db.loginCode.updateMany({
    where: { id: row.id, used: false },
    data: { used: true },
  });
  if (marked.count !== 1) return null;

  return db.user.upsert({ where: { email }, update: {}, create: { email } });
}
