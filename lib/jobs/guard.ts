import { NextResponse } from "next/server";
import { checkJobSecret } from "@/lib/jobs/auth";

/** Returns an error response if the request may not run a job, or null if it may. */
export function jobGuard(req: Request): NextResponse | null {
  const status = checkJobSecret(req.headers, process.env.JOB_SECRET);
  if (status === 200) return null;
  const error = status === 503 ? "Jobs are not configured." : "Unauthorized.";
  return NextResponse.json({ error }, { status });
}
