import type { User } from "@supabase/supabase-js";

export function isMonitoringOperator(user: User): boolean {
  const allowed = (process.env.NATIVE_MONITORING_OPERATOR_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const email = user.email?.trim().toLowerCase();
  return Boolean(email && allowed.includes(email));
}
