import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { BUSINESS } from "@/config/business";
import { db } from "@/lib/db";

const COOKIE_NAME = "session";

/** Returns the signing secret, or throws if it is missing/too short. */
export function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to a random string of 32+ characters");
  }
  return secret;
}

/** HMAC-SHA256 signature of a string, base64url encoded. */
function sign(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

/** Creates the session cookie for a user (httpOnly, secure in production). */
export async function createSession(userId: string): Promise<void> {
  const expires = Date.now() + BUSINESS.SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = `${userId}.${expires}`;
  (await cookies()).set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(expires),
  });
}

/** Deletes the session cookie (logout). */
export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}

/**
 * Returns the logged-in user, or null.
 * Checks the signature, the expiry, and that the user is not blacklisted.
 */
export async function getCurrentUser() {
  const raw = (await cookies()).get(COOKIE_NAME)?.value;
  if (!raw) return null;

  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, signature] = parts;

  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(expires) < Date.now()) return null;

  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.isBlacklisted) return null;
  return user;
}
