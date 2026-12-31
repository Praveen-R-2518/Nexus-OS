import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import {
  BACKGROUND_JOB_KINDS,
  PEOPLE_WORKER_LOCK_TTL_SECONDS,
  runBackgroundJobBatch,
} from "@/lib/people/background-jobs";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const unauthorized = requireSchedulerToken(request, "peopleMatching");
  if (unauthorized) return unauthorized;

  return withObservedScheduler("people-matching", async () => {
    try {
      const batch = await runBackgroundJobBatch(createServerClient(), {
        kind: BACKGROUND_JOB_KINDS.peopleMatch,
        limit: 1,
        lockedBy: crypto.randomUUID(),
        lockTtlSeconds: PEOPLE_WORKER_LOCK_TTL_SECONDS,
      });
      return NextResponse.json(batch, { status: batch.failed ? 502 : 200 });
    } catch {
      return NextResponse.json({ error: "People matching worker failed" }, { status: 502 });
    }
  });
}
