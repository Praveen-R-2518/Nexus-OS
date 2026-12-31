import { rateLimitDurable, requireFollowupSchedulerToken } from "@/lib/api-security";
import { FOLLOWUP_DRAIN_BUDGET_MS, respondToFollowupDrain } from "@/lib/followups/http";
import { withObservedScheduler } from "@/lib/monitoring/observe";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const deadline = Date.now() + FOLLOWUP_DRAIN_BUDGET_MS;
  const limited = await rateLimitDurable(
    request, "api:internal:scheduler:followups-drain", 30, 60_000,
    { signal: AbortSignal.timeout(3_000) },
  );
  if (limited) return limited;

  const unauthorized = requireFollowupSchedulerToken(request);
  if (unauthorized) return unauthorized;

  return withObservedScheduler("followups", () => respondToFollowupDrain({ limit: 10, deadline }));
}
