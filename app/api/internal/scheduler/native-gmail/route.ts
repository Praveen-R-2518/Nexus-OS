import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { runNativeGmailSync } from "@/lib/gmail/native-sync";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import { nativeInboundChannels } from "@/lib/native-inbound/routing";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "nativeGmail");
  if (denied) return denied;
  return withObservedScheduler("native-gmail", async () => {
    if (!nativeInboundChannels().includes("gmail")) return NextResponse.json({ status: "paused" });
    try {
      return NextResponse.json(await runNativeGmailSync(createServerClient()));
    } catch {
      return NextResponse.json({ error: "Native Gmail sync failed" }, { status: 502 });
    }
  });
}
