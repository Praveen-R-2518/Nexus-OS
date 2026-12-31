/** Install the delivery fixture in a dedicated, empty local Supabase database. */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

const url = new URL(process.env.SEND_E2E_DATABASE_URL ?? "invalid:");
if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" || !url.port) {
  throw new Error("Set SEND_E2E_DATABASE_URL to the dedicated local Supabase PostgreSQL endpoint.");
}
const db = new Client({ connectionString: url.href, connectionTimeoutMillis: 5_000 });
const migration = name => readFile(new URL("../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
const fixture = name => readFile(new URL("./sql/" + name + ".sql", import.meta.url), "utf8");

await db.connect();
try {
  await db.query("begin");
  await db.query("select pg_advisory_xact_lock(44210321)");
  const { rows: [state] } = await db.query(`
    select to_regclass('storage.objects') is not null as storage_ready,
      not exists (select 1 from pg_tables where schemaname = 'public') as empty
  `);
  if (!state.storage_ready || !state.empty) throw new Error("Expected a fresh local Supabase stack with no app schema.");

  // The Supabase stack already installed its storage schema. Keep that real schema.
  const base = await fixture("native_delivery_test_schema");
  const storageStart = base.indexOf("create schema storage;");
  const storageEnd = base.indexOf("-- Prerequisites for running the actual timer");
  if (storageStart < 0 || storageEnd < storageStart) throw new Error("Fixture storage section moved");
  await db.query(base.slice(0, storageStart) + base.slice(storageEnd));
  await db.query(await fixture("native_monitoring_test_schema"));
  await db.query(`
    grant delete on public.leads, public.followups, public.daily_reports to service_role;
    alter table public.reply_drafts add column status text not null default 'pending_approval';
    alter table public.gmail_credentials
      alter column id set default gen_random_uuid(),
      add column created_at timestamptz not null default now(),
      add column last_verified_at timestamptz,
      add column access_token_encrypted text,
      add column refresh_token_encrypted text,
      add column token_expiry timestamptz,
      add column scope text;
  `);

  const tenant = await migration("20260603090000_signup_backend_repair");
  const triggerStart = tenant.indexOf("create or replace function public.sync_workspace_and_team_from_conversation()");
  const lastTrigger = tenant.indexOf("create trigger trg_followups_workspace_from_conversation", triggerStart);
  const triggerEnd = tenant.indexOf("execute function public.sync_workspace_and_team_from_conversation();", lastTrigger);
  if (triggerStart < 0 || lastTrigger < triggerStart || triggerEnd < lastTrigger) throw new Error("Tenant fixture triggers moved");
  await db.query(tenant.slice(triggerStart, tenant.indexOf(";", triggerEnd) + 1));

  for (const name of [
    "20260713170000_gmail_backfill_jobs",
    "20261126053400_followup_worker_leases",
    "20261201040000_people_scheduler_claims",
    "20261201040100_daily_report_scheduler",
    "20261201040200_workflow_scheduler_dispatch",
    "20261201040300_scoped_inbound_events",
    "20261201040400_native_inbound_pipeline",
    "20261201040500_gmail_sync_resume",
    "20261201040600_native_intake_schedulers",
    "20261201040700_native_mailbox_imports",
    "20261201040800_native_outbound_queue",
    "20261201040900_social_publication_jobs",
    "20261201041000_native_delivery_schedulers",
    "20261201041100_social_provider_publication",
    "20261201041200_post_creative_requests",
    "20261201041300_archive_historical_email",
    "20261231180000_native_workflow_monitoring",
    "20261231190000_harden_workflow_monitoring",
  ]) {
    try {
      await db.query(await migration(name));
    } catch (error) {
      throw new Error("Could not apply " + name, { cause: error });
    }
  }
  const marker = randomUUID();
  await db.query(`
    grant select, insert, update on public.gmail_backfill_jobs to service_role;
    create function public.send_e2e_database_marker() returns uuid
      language sql stable security invoker set search_path = ''
      as $$ select '${marker}'::uuid $$;
    revoke all on function public.send_e2e_database_marker() from public, anon, authenticated;
    grant execute on function public.send_e2e_database_marker() to service_role;
    notify pgrst, 'reload schema';
  `);
  await db.query("commit");
  console.log(marker);
} finally {
  await db.end();
}
