-- Minimal platform prerequisites for the real worker migrations on disposable PostgreSQL.
-- Hosted Supabase supplies these roles and tables through the earlier migrations.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END
$$;
create schema private;
grant usage on schema private to service_role, authenticated;
create table public.organizations (id uuid primary key);
create table public.teams (id uuid primary key, organization_id uuid references public.organizations, owner_id uuid);
create table public.workspaces (id uuid primary key, team_id uuid references public.teams);
create table public.profiles (id uuid primary key, team_id uuid references public.teams);
create table public.user_profiles (id uuid primary key, organization_id uuid references public.organizations);
create table public.workspace_members (user_id uuid, team_id uuid);
create table public.gmail_credentials (
  id uuid primary key, team_id uuid references public.teams, workspace_id uuid references public.workspaces,
  credential_type text not null, status text not null, sync_enabled boolean not null default true,
  email_address text not null, imap_host text, imap_port integer, imap_tls boolean, imap_username text,
  smtp_host text, smtp_port integer, smtp_tls boolean, updated_at timestamptz default now()
);
create table public.inbound_events (
  id uuid primary key default gen_random_uuid(), platform text, external_message_id text, status text,
  team_id uuid, workspace_id uuid, attempts integer default 0, raw_payload jsonb not null default '{}', received_at timestamptz default now(), processed_at timestamptz
);
create table public.business_profiles (
  team_id uuid, workspace_id uuid, fb_page_id text, ig_account_id text, wa_phone_number_id text
);
create table public.meta_credentials (
  id uuid primary key, team_id uuid, workspace_id uuid, status text, platform text, page_id text, ig_account_id text,
  wa_phone_number_id text, updated_at timestamptz default now()
);
create table public.conversations (
  id uuid primary key, team_id uuid, workspace_id uuid, customer_email text, customer_phone text,
  source text, status text, updated_at timestamptz default now()
);
create table public.reply_drafts (
  id uuid primary key, team_id uuid, workspace_id uuid, conversation_id uuid, draft_text text,
  approval_status text default 'pending', approved_at timestamptz, rejected_at timestamptz, rejection_reason text,
  sent_at timestamptz, updated_at timestamptz default now(), provider_message_id text
);
create table public.outbound_jobs (
  id uuid primary key default gen_random_uuid(), team_id uuid, workspace_id uuid, draft_id uuid references public.reply_drafts,
  conversation_id uuid, channel text, status text default 'queued'
    check (status in ('queued','claiming','sending','sent','failed','cancelled')),
  attempts integer not null default 0, claimed_at timestamptz, sent_at timestamptz, provider_message_id text,
  last_error text, created_at timestamptz default now(), updated_at timestamptz default now()
);
create unique index outbound_jobs_draft_id_uidx on public.outbound_jobs (draft_id) where draft_id is not null;
alter table public.outbound_jobs enable row level security;
create policy outbound_jobs_team_select on public.outbound_jobs for select to authenticated
  using (team_id::text = current_setting('test.team',true));
grant select on public.outbound_jobs to authenticated;

create table public.social_posts (
  id uuid primary key, organization_id uuid references public.organizations, platforms text[], status text,
  media_url text, captions jsonb, user_description text, approval_status text, scheduled_at timestamptz,
  approved_at timestamptz, approved_by uuid, published_at timestamptz, publish_error text, updated_at timestamptz
);
create table public.social_credentials (
  id uuid primary key, organization_id uuid references public.organizations, platform text, access_token text,
  refresh_token text, access_token_encrypted text, refresh_token_encrypted text, token_expires_at timestamptz, unique(organization_id,platform)
);
grant select, insert, update, delete on all tables in schema public to service_role;
grant select, update, delete on public.reply_drafts, public.social_posts to authenticated;

create schema storage;
grant usage on schema storage to service_role, authenticated;
create table storage.objects (
  id uuid primary key, bucket_id text, name text, version text, updated_at timestamptz default now(), metadata jsonb,
  unique (bucket_id,name)
);
alter table storage.objects enable row level security;
grant select,update on storage.objects to service_role;
grant select,update,delete on storage.objects to authenticated;
create policy fixture_storage_access on storage.objects to authenticated using (true);

-- Prerequisites for running the actual timer and inbound pipeline alongside delivery.
alter table public.teams add column name text;
alter table public.workspaces add column name text, add column slug text, add column workspace_type text;
alter table public.gmail_credentials add column imap_password_encrypted text, add column last_synced_at timestamptz;
alter table public.inbound_events add unique (platform, external_message_id);
alter table public.business_profiles add column id uuid default gen_random_uuid(), add column name text,
  add column industry text, add column approval_mode text, add column high_value_threshold numeric,
  add column high_risk_score numeric, add column created_at timestamptz default now();
alter table public.conversations alter column id set default gen_random_uuid(),
  add column channel text, add column customer_name text, add column message text,
  add column received_at timestamptz, add column created_at timestamptz default now(),
  add column external_thread_id text, add column external_permalink text, add column raw_payload jsonb,
  add column classification jsonb;
alter table public.reply_drafts alter column id set default gen_random_uuid(),
  add column lead_id uuid, add column confidence numeric;
create table public.leads (
  id uuid primary key default gen_random_uuid(), team_id uuid, workspace_id uuid, conversation_id uuid,
  customer_name text, customer_email text, intent text, urgency text, risk_type text, risk_score numeric,
  next_action text, confidence numeric, estimated_value numeric default 0, status text default 'new',
  updated_at timestamptz default now()
);
create table public.followups (
  id uuid primary key default gen_random_uuid(), team_id uuid, workspace_id uuid, lead_id uuid,
  conversation_id uuid, scheduled_for timestamptz, action text, message text, status text
);
create table public.background_jobs (
  id uuid primary key default gen_random_uuid(), team_id uuid, workspace_id uuid, kind text, status text default 'queued',
  run_after timestamptz default now(), locked_at timestamptz, locked_by text, attempts integer default 0,
  error text, created_at timestamptz default now()
);
create table public.daily_reports (
  team_id uuid, workspace_id uuid, report_date date, revenue_at_risk numeric, hot_leads_count integer,
  churn_risks_count integer, replies_drafted integer, followups_scheduled integer, hours_saved numeric,
  messages_processed integer, summary text, summary_text text, unique(team_id, report_date)
);
grant select, insert, update on public.leads, public.followups, public.daily_reports to service_role;
