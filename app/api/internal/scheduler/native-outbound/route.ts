import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import { queueHeldAutopilot, runNativeOutbound } from "@/lib/native-outbound";
import { nativeOutboundQueueEnabled } from "@/lib/outbound-jobs";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "nativeOutbound");
  if (denied) return denied;
  return withObservedScheduler("native-outbound", async () => {
    if (!nativeOutboundQueueEnabled() || process.env.NATIVE_OUTBOUND_DELIVERY !== "true") {
      return NextResponse.json({ status: "paused" });
    }
    try {
      const supabase = createServerClient();
      const delivery = await runNativeOutbound(supabase);
      const autopilot = await queueHeldAutopilot(supabase);
      return NextResponse.json({ ...delivery, autopilot });
    } catch {
      return NextResponse.json({ error: "Outbound worker failed" }, { status: 502 });
    }
  });
}
