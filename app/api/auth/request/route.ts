import { NextResponse } from "next/server";
import { BUSINESS } from "@/config/business";
import { issueLoginCode, normalizeEmail } from "@/lib/auth/codes";
import { sendEmail } from "@/lib/email";

/**
 * POST /api/auth/request  { email }
 * Emails a 6-digit code and a magic link. Always answers "ok" for a valid email,
 * so nobody can use this to find out which emails have accounts.
 * Returns 429 when the hourly limit for that email is reached.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  if (!email) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });

  const code = await issueLoginCode(email);
  if (!code) {
    return NextResponse.json(
      { error: "Too many requests. Please try again in an hour." },
      { status: 429 }
    );
  }

  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const link = `${appUrl}/auth/verify?email=${encodeURIComponent(email)}&code=${code}`;
  await sendEmail(
    email,
    `Your login code: ${code}`,
    `Your login code is ${code}\n\nOr click this link to log in:\n${link}\n\n` +
      `The code expires in ${BUSINESS.LOGIN_CODE_EXPIRY_MINUTES} minutes and works once.\n` +
      `If you did not ask for this, you can ignore this email.`
  );

  return NextResponse.json({ ok: true });
}
