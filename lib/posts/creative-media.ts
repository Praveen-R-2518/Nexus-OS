import "server-only";

import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { GeneratedImage } from "./ai";
import { CreativeRequestError, type CreativeOrg } from "./creative-request";
import { parseWorkspaceId } from "@/lib/workspace-id";

const sizeLimit = 8 * 1024 * 1024;
const postMedia = "post-media";

export async function readCreativeImage(org: CreativeOrg, bucket: "post-media" | "brand-assets", path: string) {
  if (!path.startsWith(`${org.organizationId}/`) || !/^[a-z0-9_./-]{1,512}$/i.test(path)
    || path.split("/").some((value) => !value || value === "." || value === "..")) {
    throw new CreativeRequestError(400, "Choose an image owned by this workspace");
  }
  const storage = org.supabase.storage.from(bucket);
  const { data: info, error: infoError } = await storage.info(path);
  if (infoError || typeof info?.size !== "number" || info.size < 1 || info.size > sizeLimit) {
    throw new CreativeRequestError(400, "Choose a readable image under 8 MB");
  }
  const { data, error } = await storage.download(path, undefined, { signal: AbortSignal.timeout(10_000) });
  if (error || !data || data.size > sizeLimit) throw new CreativeRequestError(400, "Source image is unavailable");

  try {
    const src = sharp(Buffer.from(await data.arrayBuffer()), { limitInputPixels: 32_000_000 });
    const metadata = await src.metadata();
    if (!metadata.format || !["jpeg", "png", "webp", "gif"].includes(metadata.format) || (metadata.pages ?? 1) > 1) throw new Error();
    const bytes = await src.rotate().resize(1600,1600, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
    if (bytes.length > sizeLimit) throw new Error();
    return { bytes, filename: "source.png" };
  } catch {
    throw new CreativeRequestError(400, "Choose a valid JPEG, PNG, WebP, or still GIF image");
  }
}

export async function creativeVisionUrl(org: CreativeOrg, path: string) {
  const image = await readCreativeImage(org, postMedia, path);
  return `data:image/png;base64,${image.bytes.toString("base64")}`;
}

export async function sourceGeneration(org: CreativeOrg, id: string) {
  if (!parseWorkspaceId(id)) throw new CreativeRequestError(400, "Invalid image generation");
  const { data, error } = await org.supabase.from("post_generations").select("image_url")
    .eq("id", id).eq("organization_id", org.organizationId).maybeSingle();
  if (error) throw new CreativeRequestError(502, "Could not read the source generation");
  if (!data?.image_url) throw new CreativeRequestError(404, "Source image not found");
  return data.image_url as string;
}

export async function saveCreativeImage(org: CreativeOrg, image: GeneratedImage, parent: string | null) {
  const id = randomUUID();
  const path = `${org.organizationId}/${id}.png`;
  const storage = org.supabase.storage.from(postMedia);
  const uploaded = await storage.upload(path, image.buffer, { contentType: "image/png", upsert: false });
  if (uploaded.error) throw new CreativeRequestError(502, "Could not store the generated image");
  const written = await org.supabase.from("post_generations").insert({
    id, organization_id: org.organizationId, prompt: image.prompt, image_url: path,
    parent_generation_id: parent, model: image.model, created_by: org.user.id,
  });
  if (written.error) {
    // An insert may have committed before its response was lost. Remove only confirmed orphans.
    const { data, error } = await org.supabase.from("post_generations").select("id")
      .eq("id", id).eq("organization_id", org.organizationId).maybeSingle();
    if (!data?.id) {
      if (!error) await storage.remove([path]).catch(() => {});
      throw new CreativeRequestError(502, "Could not save the image generation");
    }
  }
  return { generation_id: id, image_path: path, enhanced_prompt: image.prompt };
}

export async function renderCreativeImage(org: CreativeOrg, body: Record<string, unknown>) {
  const path = body.image_path;
  if (typeof path !== "string" || !path.startsWith(`${org.organizationId}/`)) throw new Error("invalid_saved_image");
  const signed = await org.supabase.storage.from(postMedia).createSignedUrl(path, 24 * 60 * 60);
  // The durable path remains usable by the composer or by a replay that can sign again.
  return { ...body, signed_url: signed.data?.signedUrl ?? null };
}
