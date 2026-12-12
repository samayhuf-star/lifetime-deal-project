import { runAiChecks } from "@/lib/ai-checks/run";
import { BUSINESS } from "@/config/business";
import { db } from "@/lib/db";

const MINUTE = 60 * 1000;

export type AiQueueResult = { requeued: number; checked: number; more: boolean };

/**
 * Handles the AI check queue. SUBMITTED is the queue, so no application is ever lost:
 *  1. Checks that started more than AI_STUCK_MINUTES ago and never finished go back to SUBMITTED.
 *  2. SUBMITTED applications older than AI_QUEUE_WAIT_MINUTES are checked one by one.
 * `limit` (optional) caps how many are checked; `deadline` (a Date.now() value) stops new checks from starting.
 * `more` is true when applications may still be waiting. Shared by scripts/ai-check.ts and the HTTP route.
 */
export async function processAiQueue(opts: { limit?: number; deadline?: number; now?: number }): Promise<AiQueueResult> {
  const now = opts.now ?? Date.now();
  const requeued = await db.application.updateMany({
    where: { status: "AI_CHECKING", updatedAt: { lt: new Date(now - BUSINESS.JOBS.AI_STUCK_MINUTES * MINUTE) } },
    data: { status: "SUBMITTED" },
  });
  const waiting = await db.application.findMany({
    where: { status: "SUBMITTED", submittedAt: { lt: new Date(now - BUSINESS.JOBS.AI_QUEUE_WAIT_MINUTES * MINUTE) } },
    orderBy: { submittedAt: "asc" },
    ...(opts.limit === undefined ? {} : { take: opts.limit + 1 }), // one extra row tells us whether more are waiting
    select: { id: true },
  });

  let checked = 0;
  let more = opts.limit !== undefined && waiting.length > opts.limit;
  for (const a of waiting.slice(0, opts.limit ?? waiting.length)) {
    if (opts.deadline !== undefined && Date.now() > opts.deadline) {
      more = true;
      break;
    }
    await runAiChecks(a.id);
    checked++;
  }
  return { requeued: requeued.count, checked, more };
}
