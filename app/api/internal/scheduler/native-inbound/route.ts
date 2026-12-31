import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import { nativeInboundChannels } from "@/lib/native-inbound/routing";
import { runNativeInbound } from "@/lib/native-inbound/worker";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "nativeInbound");
  if (denied) return denied;
  return withObservedScheduler("native-inbound", async () => {
    const channels = nativeInboundChannels();
    if (!channels.length) return NextResponse.json({ status: "paused" });
    try {
      return NextResponse.json(await runNativeInbound(createServerClient(), channels));
    } catch {
      return NextResponse.json({ error: "Native intake run failed" }, { status: 502 });
    }
  });
}
