import { JSON_LIMITS, jsonError, rateLimit, readJsonObjectWithLimit, requireApiOrgContext } from "@/lib/api-security";
import { enhanceCaption } from "@/lib/posts/ai";
import { observeSchedulerResponse } from "@/lib/monitoring/observe";
import { creativeRequest } from "@/lib/posts/creative-request";
import { POST_PLATFORMS } from "@/lib/posts/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const limited = rateLimit(request, "api:posts:enhance", 20, 60_000);
  if (limited) return limited;
  const org = await requireApiOrgContext();
  if (!org.ok) return org.response;
  const parsed = await readJsonObjectWithLimit(request, JSON_LIMITS.small);
  if (!parsed.ok) return parsed.response;

  const { body } = parsed;
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  const platform = POST_PLATFORMS.find((item) => item === body.platform) ?? null;
  if (!caption || caption.length > 8_000) return jsonError("Enter a caption of up to 8,000 characters", 400);
  const startedAt = Date.now();
  return observeSchedulerResponse("creative", startedAt, await creativeRequest(request, org, "enhance-caption", { caption, platform }, async () => ({
    caption: await enhanceCaption({ caption, platform }),
  })));
}
