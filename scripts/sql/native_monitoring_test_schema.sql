-- Additional prerequisites on top of native_delivery_test_schema.sql.
-- Use the actual queue migrations so ownership defaults and constraints match workers.
alter table public.background_jobs add column updated_at timestamptz default now();
create table public.ai_usage (
  team_id uuid references public.teams,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz default now()
);
grant select on public.ai_usage to service_role;
