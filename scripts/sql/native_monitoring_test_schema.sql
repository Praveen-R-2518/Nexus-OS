DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END
$$;

create schema if not exists private;
grant usage on schema private to service_role, authenticated;

create table public.organizations (id uuid primary key);
create table public.teams (
  id uuid primary key,
  organization_id uuid references public.organizations
);
create table public.followups (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  status text,
  scheduled_for timestamptz,
  claim_expires_at timestamptz
);
create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  kind text,
  status text,
  run_after timestamptz default now(),
  locked_at timestamptz,
  attempts integer default 0,
  created_at timestamptz default now()
);
create table public.daily_report_runs (
  team_id uuid references public.teams,
  report_date date,
  claim_token uuid,
  completed boolean not null default false,
  available_at timestamptz not null,
  primary key (team_id, report_date)
);
create table public.scoped_inbound_events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  status text,
  attempts integer default 0,
  available_at timestamptz default now(),
  claim_expires_at timestamptz,
  received_at timestamptz default now()
);
create table public.native_gmail_sync (
  credential_id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  available_at timestamptz default now(),
  lease_until timestamptz,
  last_error text
);
create table public.gmail_backfill_jobs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  status text,
  native_owner boolean default true,
  available_at timestamptz default now(),
  lease_until timestamptz
);
create table public.native_mailbox_sync (
  credential_id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  available_at timestamptz default now(),
  lease_until timestamptz,
  last_error text
);
create table public.outbound_jobs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams,
  status text,
  attempts integer default 0,
  approved_revision uuid,
  available_at timestamptz default now(),
  lease_until timestamptz,
  created_at timestamptz default now()
);
create table public.social_publication_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations,
  status text,
  available_at timestamptz default now(),
  lease_until timestamptz
);
create table public.ai_usage (
  team_id uuid references public.teams,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz default now()
);
create table private.post_creative_requests (
  organization_id uuid,
  actor_id uuid,
  operation text,
  request_id uuid,
  response jsonb,
  expires_at timestamptz default now() + interval '24 hours'
);

grant select, insert, update, delete on all tables in schema public to service_role;
grant select, insert, update, delete on private.post_creative_requests to service_role;
