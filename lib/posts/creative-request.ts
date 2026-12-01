import "server-only";

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { ApiOrgContextResult } from "@/lib/api-security";
import { jsonError, rateLimitDurable } from "@/lib/api-security";
import { createServerClient } from "@/lib/supabase";
import { parseWorkspaceId } from "@/lib/workspace-id";
import { OpenAINotConfiguredError } from "./ai";

export type CreativeOrg = Extract<ApiOrgContextResult, { ok: true }>;

export class CreativeRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Operation = "generate-image" | "edit-image" | "generate-captions" | "vision-caption" | "enhance-caption";
type Result = { status: number; body: Record<string, unknown> };

export async function creativeRequest(
  request: Request, org: CreativeOrg, operation: Operation, input: unknown,
  work: () => Promise<Record<string, unknown>>,
  render: (body: Record<string, unknown>) => Promise<Record<string, unknown>> = async (body) => body,
) {
  const id = request.headers.get("idempotency-key");
  if (id !== null && !parseWorkspaceId(id)) return jsonError("Invalid request ID", 400);
  const rpcArgs = { p_org: org.organizationId, p_actor: org.user.id, p_operation: operation, p_request: id };
  const service = id ? createServerClient() : null;
  let token: string | undefined;
  let result: Result | undefined;
  try {
    if (service) {
      const claim = await service.rpc("claim_post_creative_request", {
        ...rpcArgs, p_hash: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
      }).abortSignal(AbortSignal.timeout(4_000));
      if (claim.error || !claim.data) return jsonError("Creative request could not start", 503);
      switch (claim.data.status) {
        case "claimed": token = claim.data.token; break;
        case "completed": result = claim.data.response; break;
        case "forbidden": return jsonError("Workspace access changed", 403);
        case "processing": return jsonError("This request is already in progress", 409);
        default: return jsonError("This request ID was used with different input", 409);
      }
    }

    if (!result) {
      try {
        const image = operation.endsWith("-image");
        const limited = await rateLimitDurable(request, image ? "api:posts:image-daily" : "api:posts:caption-daily",
          image ? 25 : 150, 86_400_000, { key: org.organizationId });
        if (limited) throw new CreativeRequestError(limited.status, "Workspace creative request limit reached");
        result = { status: 200, body: await work() };
      } catch (error) {
        result = error instanceof CreativeRequestError ? { status: error.status, body: { error: error.message } }
          : error instanceof OpenAINotConfiguredError ? { status: 503, body: { error: error.message } }
          : { status: 502, body: { error: "Creative request failed" } };
      }
      if (service && token) {
        const saved = await service.rpc("finish_post_creative_request", {
          ...rpcArgs, p_token: token, p_response: result,
        }).abortSignal(AbortSignal.timeout(4_000));
        if (saved.error || saved.data !== true) console.error("[posts/creative] result_checkpoint_failed", operation);
      }
    }
    return NextResponse.json(result.status === 200 ? await render(result.body) : result.body, { status: result.status });
  } catch {
    return jsonError("Creative request result is unavailable", 502);
  }
}
