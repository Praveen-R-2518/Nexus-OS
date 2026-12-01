import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { runNativeMailboxSync } from "@/lib/mailbox/native-sync";
import { nativeInboundChannels } from "@/lib/native-inbound/routing";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "nativeMailbox");
  if (denied) return denied;
  if (!nativeInboundChannels().includes("email")) return NextResponse.json({ status: "paused" });
  try {
    return NextResponse.json(await runNativeMailboxSync(createServerClient()));
  } catch {
    return NextResponse.json({ error: "Mailbox scheduler failed" }, { status: 502 });
  }
}
