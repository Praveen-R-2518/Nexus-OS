import "server-only";

import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase";
import { drainDueFollowups } from "./drain";

export const FOLLOWUP_DRAIN_BUDGET_MS = 110_000;

export async function respondToFollowupDrain({
  limit,
  deadline,
  legacy = false,
}: { limit?: unknown; deadline: number; legacy?: boolean }) {
  let supabase;
  try {
    supabase = createServerClient();
  } catch {
    return NextResponse.json(
      { success: false, error: "Server configuration error" },
      { status: 500 },
    );
  }

  const { counts, queueUnavailable } = await drainDueFollowups(supabase, { limit, deadline });
  if (queueUnavailable) {
    console.error("[followups drain] could not claim due follow-ups");
    return NextResponse.json(
      { success: false, error: "Failed to drain follow-ups", ...(!legacy && counts) },
      { status: 502 },
    );
  }

  return NextResponse.json({
    success: true,
    ...counts,
    skipped: legacy ? counts.claimed === 0 : counts.skipped,
  });
}
