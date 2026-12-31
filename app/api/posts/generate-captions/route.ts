import { JSON_LIMITS, jsonError, rateLimit, readJsonObjectWithLimit, requireApiOrgContext } from "@/lib/api-security";
import { generatePlatformCaptions } from "@/lib/posts/ai";
import { creativeVisionUrl } from "@/lib/posts/creative-media";
import { observeSchedulerResponse } from "@/lib/monitoring/observe";
import { creativeRequest } from "@/lib/posts/creative-request";
import { POST_PLATFORMS } from "@/lib/posts/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const limited = rateLimit(request, "api:posts:captions", 20, 60_000);
  if (limited) return limited;
  const org = await requireApiOrgContext();
  if (!org.ok) return org.response;
  const parsed = await readJsonObjectWithLimit(request, JSON_LIMITS.medium);
  if (!parsed.ok) return parsed.response;

  const { body } = parsed;
  const mediaPath = typeof body.mediaUrl === "string" ? body.mediaUrl.trim() : "";
  const userDescription = typeof body.userDescription === "string" ? body.userDescription.trim() : "";
  const selected = Array.isArray(body.platforms) ? body.platforms : [];
  const platforms = POST_PLATFORMS.filter((platform) => selected.includes(platform));
  if (!userDescription || userDescription.length > 8_000 || !platforms.length) {
    return jsonError("Enter a description of up to 8,000 characters and select a platform", 400);
  }
  const startedAt = Date.now();
  return observeSchedulerResponse("creative", startedAt, await creativeRequest(request, org, "generate-captions", { mediaPath, userDescription, platforms }, async () => {
    const imageDataUrl = mediaPath ? await creativeVisionUrl(org, mediaPath) : null;
    const captions = await generatePlatformCaptions({ userDescription, platforms, imageDataUrl });
    return { captions };
  }));
}
