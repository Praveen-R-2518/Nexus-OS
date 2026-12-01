-- Add the later schema pieces the worker needs to 0001_initial_schema.sql.
create table public.workspaces (
  id uuid primary key,
  team_id uuid not null references public.teams (id)
);

alter table public.conversations add column workspace_id uuid references public.workspaces (id);
alter table public.leads add column workspace_id uuid references public.workspaces (id);
alter table public.followups add column workspace_id uuid references public.workspaces (id);
alter table public.reply_drafts add column workspace_id uuid references public.workspaces (id);
alter table public.reply_drafts add column approval_status text default 'pending';
alter table public.workflow_logs add column workspace_id uuid references public.workspaces (id);

create table public.ai_usage (
  team_id uuid not null references public.teams (id),
  workflow_name text not null,
  model text not null,
  input_tokens integer,
  output_tokens integer
);

create table public.outbound_jobs (
  draft_id uuid references public.reply_drafts (id),
  status text not null default 'queued'
);

grant select, insert, update, delete on all tables in schema public to service_role;
grant select, insert, update, delete on public.followups, public.reply_drafts to authenticated;
