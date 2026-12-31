import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import { catchUpDailyReports } from "@/lib/reports/daily-buyback";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const unauthorized = requireSchedulerToken(request, "dailyReports");
  if (unauthorized) return unauthorized;

  return withObservedScheduler("daily-report", async () => {
    try {
      const result = await catchUpDailyReports(createServerClient());
      return NextResponse.json(result, { status: result.failed ? 502 : 200 });
    } catch {
      return NextResponse.json({ error: "Daily report scheduler failed" }, { status: 502 });
    }
  });
}
