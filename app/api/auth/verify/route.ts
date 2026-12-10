import { NextResponse } from "next/server";
import { consumeLoginCode, normalizeEmail } from "@/lib/auth/codes";
import { createSession } from "@/lib/auth/session";

/**
 * POST /api/auth/verify  { email, code }
 * Checks the code (typed in, or from the magic link page). On success the
 * user is created if new, and the session cookie is set.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  const user = email ? await consumeLoginCode(email, code) : null;
  if (!user) {
    return NextResponse.json({ error: "That code is wrong or has expired." }, { status: 400 });
  }
  if (user.isBlacklisted) {
    return NextResponse.json({ error: "This account cannot log in." }, { status: 403 });
  }

  await createSession(user.id);
  return NextResponse.json({ ok: true });
}
