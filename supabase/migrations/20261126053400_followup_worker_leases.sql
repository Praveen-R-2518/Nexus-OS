-- WF4 and the internal scheduler share this queue. Cron activation is separate.
create schema if not exists private;

alter table public.followups
  add column claim_token uuid,
  add column claim_expires_at timestamptz;

alter table public.reply_drafts
  add column followup_id uuid references public.followups (id) on delete set null;

create unique index reply_drafts_followup_id_uidx
  on public.reply_drafts (followup_id) where followup_id is not null;

create index followups_available_at_idx on public.followups
  ((case when status = 'processing' then claim_expires_at else scheduled_for end))
  where team_id is not null
    and (status in ('pending', 'scheduled') or (status = 'processing' and claim_token is not null));

-- Both claim and Cron use the same indexable eligibility predicate. Processing
-- rows from the legacy worker have no token and require manual reconciliation.
create view private.followup_queue with (security_invoker = true) as
select id, scheduled_for,
  case when status = 'processing' then claim_expires_at else scheduled_for end as available_at
from public.followups
where team_id is not null
  and (status in ('pending', 'scheduled') or (status = 'processing' and claim_token is not null));

revoke all on private.followup_queue from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, update on private.followup_queue to service_role;

-- The existing tenant table grants permit direct writes. Keep the new ownership
-- fields worker-owned while preserving legacy writes and foreign-key cleanup.
create function private.reject_followup_worker_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Follow-up worker fields are service-managed' using errcode = '42501';
end;
$$;

revoke all on function private.reject_followup_worker_write() from public, anon, authenticated;

create trigger guard_followup_lease_insert
before insert on public.followups for each row
when (current_user in ('anon', 'authenticated')
  and (new.claim_token is not null or new.claim_expires_at is not null))
execute function private.reject_followup_worker_write();

create trigger guard_followup_lease_update
before update on public.followups for each row
when (current_user in ('anon', 'authenticated')
  and (new.claim_token is distinct from old.claim_token
    or new.claim_expires_at is distinct from old.claim_expires_at))
execute function private.reject_followup_worker_write();

create trigger guard_reply_draft_followup_insert
before insert on public.reply_drafts for each row
when (current_user in ('anon', 'authenticated') and new.followup_id is not null)
execute function private.reject_followup_worker_write();

create trigger guard_reply_draft_followup_update
before update of followup_id on public.reply_drafts for each row
when (current_user in ('anon', 'authenticated')
  and new.followup_id is distinct from old.followup_id
  and (new.followup_id is not null or pg_trigger_depth() = 0))
execute function private.reject_followup_worker_write();

-- Resolve and lock tenant-checked references before reading prompt data or
-- inserting the draft. Nullable workspace and conversation fields are valid
-- for older rows. Every populated reference must agree.
create function private.followup_draft_context(p_followup public.followups)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lead public.leads%rowtype;
  v_conversation public.conversations%rowtype;
  v_conversation_id uuid;
  v_workspace_id uuid;
  v_context jsonb;
begin
  if p_followup.lead_id is not null then
    select * into v_lead from public.leads
    where id = p_followup.lead_id and team_id = p_followup.team_id
    for share;
    if not found then return null; end if;
  end if;

  if p_followup.conversation_id is not null and v_lead.conversation_id is not null
    and p_followup.conversation_id <> v_lead.conversation_id then
    return null;
  end if;

  v_conversation_id := coalesce(p_followup.conversation_id, v_lead.conversation_id);
  if v_conversation_id is not null then
    select * into v_conversation from public.conversations
    where id = v_conversation_id and team_id = p_followup.team_id
    for share;
    if not found then return null; end if;
  end if;

  v_workspace_id := coalesce(p_followup.workspace_id, v_lead.workspace_id, v_conversation.workspace_id);
  if v_workspace_id is not null then
    if (v_lead.workspace_id is not null and v_lead.workspace_id <> v_workspace_id)
      or (v_conversation.workspace_id is not null and v_conversation.workspace_id <> v_workspace_id) then
      return null;
    end if;
    perform 1 from public.workspaces
    where id = v_workspace_id and team_id = p_followup.team_id
    for share;
    if not found then return null; end if;
  end if;

  v_context := jsonb_build_object(
    'workspace_id', v_workspace_id,
    'conversation_id', v_conversation_id,
    'customer_name', v_lead.customer_name,
    'intent', v_lead.intent,
    'original_message', v_conversation.message
  );
  -- Reject edits made while AI was drafting from this snapshot.
  return v_context || jsonb_build_object('version', encode(sha256(convert_to(
    jsonb_build_array(p_followup.team_id, p_followup.lead_id, v_context)::text, 'UTF8'
  )), 'hex'));
end;
$$;

revoke all on function private.followup_draft_context(public.followups) from public, anon, authenticated;
grant execute on function private.followup_draft_context(public.followups) to service_role;

create function public.claim_due_followup()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_followup public.followups%rowtype;
begin
  select id into v_id from private.followup_queue
  where available_at <= statement_timestamp()
  order by scheduled_for, id
  limit 1
  for update skip locked;

  if not found then return null; end if;

  update public.followups
  set status = 'processing',
      claim_token = gen_random_uuid(),
      claim_expires_at = clock_timestamp() + interval '5 minutes'
  where id = v_id
  returning * into v_followup;

  return jsonb_build_object(
    'id', v_followup.id,
    'team_id', v_followup.team_id,
    'claim_token', v_followup.claim_token,
    'context', private.followup_draft_context(v_followup)
  );
end;
$$;

create function public.finalize_followup_draft(
  p_followup_id uuid, p_claim_token uuid, p_context_version text, p_draft_text text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_followup public.followups%rowtype;
  v_context jsonb;
  v_workspace_id uuid;
begin
  select * into v_followup from public.followups
  where id = p_followup_id and status = 'processing' and claim_token = p_claim_token
  for update;

  if not found or (v_followup.claim_expires_at > clock_timestamp()) is not true then return false; end if;

  v_context := private.followup_draft_context(v_followup);
  if v_context is null or v_context->>'version' is distinct from p_context_version then
    raise exception 'Follow-up drafting context changed' using errcode = '23514';
  end if;
  if (v_followup.claim_expires_at > clock_timestamp()) is not true then return false; end if;

  v_workspace_id := (v_context->>'workspace_id')::uuid;

  insert into public.reply_drafts (
    followup_id, lead_id, conversation_id, team_id, workspace_id, draft_text,
    confidence, approval_status, status
  ) values (
    v_followup.id, v_followup.lead_id, (v_context->>'conversation_id')::uuid,
    v_followup.team_id, v_workspace_id, p_draft_text, 0.75, 'pending', 'pending_approval'
  );

  update public.followups
  set status = 'drafted', claim_token = null, claim_expires_at = null
  where id = v_followup.id;

  insert into public.workflow_logs (team_id, workspace_id, workflow_name, step, result, payload)
  values (v_followup.team_id, v_workspace_id, 'followup', 'followup_draft_created', 'success',
    jsonb_build_object('lead_id', v_followup.lead_id, 'followup_id', v_followup.id));

  return true;
end;
$$;

create function public.retry_followup_draft(p_followup_id uuid, p_claim_token uuid, p_error text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_followup public.followups%rowtype;
  v_workspace_id uuid;
begin
  select * into v_followup from public.followups
  where id = p_followup_id and status = 'processing' and claim_token = p_claim_token
  for update;

  if not found or (v_followup.claim_expires_at > clock_timestamp()) is not true then return false; end if;

  select id into v_workspace_id from public.workspaces
  where id = v_followup.workspace_id and team_id = v_followup.team_id
  for share;

  if (v_followup.claim_expires_at > clock_timestamp()) is not true then return false; end if;

  update public.followups
  set status = 'pending', scheduled_for = clock_timestamp() + interval '15 minutes',
      claim_token = null, claim_expires_at = null
  where id = v_followup.id;

  insert into public.workflow_logs (team_id, workspace_id, workflow_name, step, result, payload, error)
  values (v_followup.team_id, v_workspace_id, 'followup', 'followup_draft_failed', 'error',
    jsonb_build_object('followup_id', v_followup.id), left(p_error, 2000));

  return true;
end;
$$;

revoke all on function public.claim_due_followup() from public, anon, authenticated;
revoke all on function public.finalize_followup_draft(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.retry_followup_draft(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.claim_due_followup() to service_role;
grant execute on function public.finalize_followup_draft(uuid, uuid, text, text) to service_role;
grant execute on function public.retry_followup_draft(uuid, uuid, text) to service_role;
