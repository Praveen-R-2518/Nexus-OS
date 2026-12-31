import { JSON_LIMITS, jsonError, rateLimit, readJsonObjectWithLimit, requireApiOrgContext } from "@/lib/api-security";
import { captionFromImage } from "@/lib/posts/ai";
import { creativeVisionUrl } from "@/lib/posts/creative-media";
import { observeSchedulerResponse } from "@/lib/monitoring/observe";
import { creativeRequest } from "@/lib/posts/creative-request";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const limited = rateLimit(request, "api:posts:vision", 20, 60_000);
  if (limited) return limited;
  const org = await requireApiOrgContext();
  if (!org.ok) return org.response;
  const parsed = await readJsonObjectWithLimit(request, JSON_LIMITS.small);
  if (!parsed.ok) return parsed.response;

  const { body } = parsed;
  const mediaPath = typeof body.mediaUrl === "string" ? body.mediaUrl.trim() : "";
  const hint = typeof body.hint === "string" ? body.hint.trim() : null;
  if (!mediaPath || (hint && hint.length > 8_000)) {
    return jsonError("Choose an image and keep the caption hint under 8,000 characters", 400);
  }
  const startedAt = Date.now();
  return observeSchedulerResponse("creative", startedAt, await creativeRequest(request, org, "vision-caption", { mediaPath, hint }, async () => {
    const imageDataUrl = await creativeVisionUrl(org, mediaPath);
    return { caption: await captionFromImage({ imageDataUrl, hint }) };
  }));
}
