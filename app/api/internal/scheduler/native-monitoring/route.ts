import { NextResponse } from "next/server";
import { rateLimitDurable, requireSchedulerToken } from "@/lib/api-security";
import { runNativeMonitoring } from "@/lib/monitoring/engine";
import { createSupabaseMonitoringDb } from "@/lib/monitoring/supabase-db";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const limited = await rateLimitDurable(
    request, "api:internal:scheduler:native-monitoring", 12, 60_000,
    { signal: AbortSignal.timeout(3_000) },
  );
  if (limited) return limited;

  const denied = requireSchedulerToken(request, "nativeMonitoring");
  if (denied) return denied;

  try {
    const result = await runNativeMonitoring(createSupabaseMonitoringDb(createServerClient()));
    return NextResponse.json(result, { status: result.success ? 200 : 502 });
  } catch {
    return NextResponse.json({ error: "Native monitoring run failed" }, { status: 502 });
  }
}
