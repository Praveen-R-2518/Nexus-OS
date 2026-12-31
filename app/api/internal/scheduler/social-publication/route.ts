import { isSocialPublishingEnabled } from "@/lib/feature-flags";
import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { withObservedScheduler } from "@/lib/monitoring/observe";
import { nativeSocialQueueEnabled, runSocialPublications } from "@/lib/posts/publication-jobs";
import { createPublicationAdapters } from "@/lib/social/publication-adapters";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "socialPublication");
  if (denied) return denied;
  return withObservedScheduler("social-publication", async () => {
    if (!nativeSocialQueueEnabled() || !isSocialPublishingEnabled()) return NextResponse.json({ status: "paused" });
    try {
      const supabase = createServerClient();
      return NextResponse.json(await runSocialPublications(supabase, createPublicationAdapters(supabase)));
    } catch {
      return NextResponse.json({ error: "Social publication worker failed" }, { status: 502 });
    }
  });
}
