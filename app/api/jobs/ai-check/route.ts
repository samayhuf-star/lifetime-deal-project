import { NextResponse } from "next/server";
import { BUSINESS } from "@/config/business";
import { processAiQueue } from "@/lib/jobs/ai-queue";
import { jobGuard } from "@/lib/jobs/guard";

/**
 * POST /api/jobs/ai-check
 * Works through the AI check queue (applications with status SUBMITTED), a few per call so the
 * request ends in time. Call it every minute or so with "Authorization: Bearer <JOB_SECRET>".
 * Also puts checks that died half-way (AI_CHECKING for too long) back in the queue.
 * "more": true means applications are still waiting. Scores and reports are never returned.
 */
export async function POST(req: Request) {
  const denied = jobGuard(req);
  if (denied) return denied;

  try {
    const r = await processAiQueue({
      limit: BUSINESS.JOBS.AI_CHECKS_PER_CALL,
      deadline: Date.now() + BUSINESS.JOBS.TIME_BUDGET_MS,
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    console.error("AI check job failed", err);
    return NextResponse.json({ ok: false, error: "AI check job failed." }, { status: 500 });
  }
}
