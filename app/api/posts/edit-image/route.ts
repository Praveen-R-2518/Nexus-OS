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
  const editOf = typeof body.editOf === "string" ? body.editOf.trim() : "";
  const prompt = typeof body.editInstruction === "string" ? body.editInstruction.trim() : "";
  if (!editOf || !prompt || prompt.length > 8_000) {
    return jsonError("Choose a source image and enter up to 8,000 characters of instructions", 400);
  }
  const startedAt = Date.now();
  return observeSchedulerResponse("creative", startedAt, await creativeRequest(request, org, "edit-image", { editOf, prompt }, async () => {
    const path = await sourceGeneration(org, editOf);
    const reference = await readCreativeImage(org, "post-media", path);
    return saveCreativeImage(org, await generateImage({ prompt, reference }), editOf);
  }, (body) => renderCreativeImage(org, body)));
}
