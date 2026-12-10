import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth/session";

/** POST /api/auth/logout — clears the session cookie and goes to the home page. */
export async function POST() {
  await destroySession();
  // APP_URL is used because behind Nginx the request URL would show the internal address.
  return NextResponse.redirect(new URL("/", process.env.APP_URL ?? "http://localhost:3000"), 303);
}
