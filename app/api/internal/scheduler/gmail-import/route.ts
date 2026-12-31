import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { runNativeGmailBackfill } from "@/lib/gmail/native-backfill";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import { nativeInboundChannels } from "@/lib/native-inbound/routing";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "gmailImport");
  if (denied) return denied;
  return withObservedScheduler("gmail-import", async () => {
    if (!nativeInboundChannels().includes("gmail")) return NextResponse.json({ status: "paused" });
    try {
      return NextResponse.json(await runNativeGmailBackfill(createServerClient()));
    } catch {
      return NextResponse.json({ error: "Mailbox scheduler failed" }, { status: 502 });
    }
  });
}
