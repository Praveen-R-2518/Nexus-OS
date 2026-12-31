import { JSON_LIMITS, jsonError, rateLimit, readJsonObjectWithLimit, requireApiOrgContext } from "@/lib/api-security";
import { generateImage } from "@/lib/posts/ai";
import { readCreativeImage, renderCreativeImage, saveCreativeImage, sourceGeneration } from "@/lib/posts/creative-media";
import { observeSchedulerResponse } from "@/lib/monitoring/observe";
import { creativeRequest } from "@/lib/posts/creative-request";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const limited = rateLimit(request, "api:posts:image", 5, 60_000);
  if (limited) return limited;
  const org = await requireApiOrgContext();
  if (!org.ok) return org.response;
  const parsed = await readJsonObjectWithLimit(request, JSON_LIMITS.small);
  if (!parsed.ok) return parsed.response;

  const { body } = parsed;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const parent = typeof body.parentGenerationId === "string" ? body.parentGenerationId.trim() || null : null;
  const asset = typeof body.referenceAssetPath === "string" ? body.referenceAssetPath.trim() || null : null;
  if (!prompt || prompt.length > 8_000) return jsonError("Enter an image prompt of up to 8,000 characters", 400);

  const startedAt = Date.now();
  return observeSchedulerResponse("creative", startedAt, await creativeRequest(request, org, "generate-image", { prompt, parent, asset }, async () => {
    if (parent) await sourceGeneration(org, parent);
    const reference = asset ? await readCreativeImage(org, "brand-assets", asset) : null;
    return saveCreativeImage(org, await generateImage({ prompt, reference }), parent);
  }, (body) => renderCreativeImage(org, body)));
}
