import { isSocialPublishingEnabled } from "@/lib/feature-flags";
import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/lib/api-security";
import { nativeSocialQueueEnabled, runSocialPublications } from "@/lib/posts/publication-jobs";
import { createServerClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = requireSchedulerToken(request, "socialPublication");
  if (denied) return denied;
  if (!nativeSocialQueueEnabled() || !isSocialPublishingEnabled()) return NextResponse.json({ status: "paused" });
  try {
    return NextResponse.json(await runSocialPublications(createServerClient()));
  } catch {
    return NextResponse.json({ error: "Social publication worker failed" }, { status: 502 });
  }
}
