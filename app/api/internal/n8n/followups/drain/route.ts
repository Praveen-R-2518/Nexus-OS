import {
  JSON_LIMITS,
  rateLimitDurable,
  readJsonObjectWithLimit,
  requireN8nBootstrapToken,
} from "@/lib/api-security";
import { FOLLOWUP_DRAIN_BUDGET_MS, respondToFollowupDrain } from "@/lib/followups/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST /api/internal/n8n/followups/drain
 *
 * WF4 scheduler: claim due follow-ups and persist approval-gated drafts in-app.
 * Bootstrap/ingest token. Empty body is allowed.
 */
export async function POST(request: Request) {
  const deadline = Date.now() + FOLLOWUP_DRAIN_BUDGET_MS;
  const limited = await rateLimitDurable(
    request,
    "api:internal:n8n:followups-drain",
    30,
    60_000,
  );
  if (limited) return limited;

  const unauthorized = requireN8nBootstrapToken(request);
  if (unauthorized) return unauthorized;

  let limit: unknown;
  const contentLength = request.headers.get("content-length");
  const hasBody = contentLength ? Number.parseInt(contentLength, 10) > 0 : false;
  if (hasBody) {
    const parsed = await readJsonObjectWithLimit(request, JSON_LIMITS.small);
    if (!parsed.ok) return parsed.response;
    limit = parsed.body.limit;
  }

  return respondToFollowupDrain({ limit, deadline, legacy: true });
}
