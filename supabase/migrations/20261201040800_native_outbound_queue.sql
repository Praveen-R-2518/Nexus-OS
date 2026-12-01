alter table public.outbound_jobs
  drop constraint outbound_jobs_status_check,
  add constraint outbound_jobs_status_check check (status in ('queued','claiming','sending','sent','failed','cancelled','needs_review')),
  add column approved_revision uuid,
  add column approval_actor uuid,
  add column claim_token uuid,
  add column lease_until timestamptz,
  add column available_at timestamptz not null default now(),
  add column dispatch_started_at timestamptz;
-- Unlike a partial index, this also supports PostgREST's legacy on_conflict=draft_id.
create unique index outbound_jobs_draft_id_key on public.outbound_jobs (draft_id);
drop index public.outbound_jobs_draft_id_uidx;
create index outbound_jobs_native_due_idx on public.outbound_jobs (available_at, id)
  where approved_revision is not null and status in ('queued','claiming','sending');

create table private.outbound_approval_snapshots (
  job_id uuid primary key references public.outbound_jobs(id) on delete cascade,
  sender jsonb not null,
  recipient text not null,
  content_hash bytea not null
);
alter table private.outbound_approval_snapshots enable row level security;
grant select, insert, update on private.outbound_approval_snapshots to service_role;

create function private.outbound_sender(c public.conversations) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with account as (
    select receiving_account_id as id from public.scoped_inbound_events e
    where e.conversation_id = c.id and e.team_id = c.team_id and e.workspace_id = c.workspace_id
    limit 1
  ), candidates as (
    select g.id, g.email_address as identity,
      case when g.credential_type = 'oauth' then 'gmail' else 'smtp' end as kind,
      case when g.credential_type = 'imap' then jsonb_build_object(
        'host', g.smtp_host, 'port', coalesce(g.smtp_port, 587), 'tls', coalesce(g.smtp_tls, false),
        'user', trim(coalesce(nullif(g.imap_username, ''), g.email_address))
      ) end as endpoint,
      case when g.credential_type = 'oauth' then 0 else 1 end as priority, g.updated_at
    from public.gmail_credentials g
    where c.source in ('gmail','email') and g.team_id = c.team_id and g.workspace_id = c.workspace_id
      and g.status = 'connected' and (g.credential_type = 'oauth'
        or (g.credential_type = 'imap' and g.imap_host is not null and g.smtp_host is not null))
      and (not exists (select 1 from account) or g.id::text = (select id from account))
    union all
    select m.id, case when m.platform = 'whatsapp' then m.wa_phone_number_id else m.page_id end,
      m.platform, null, 0, m.updated_at
    from public.meta_credentials m
    where m.platform = c.source and m.team_id = c.team_id and m.workspace_id = c.workspace_id
      and m.status = 'connected' and (not exists (select 1 from account) or
        case m.platform when 'whatsapp' then m.wa_phone_number_id
          when 'instagram' then m.ig_account_id else m.page_id end = (select id from account))
  )
  select jsonb_strip_nulls(jsonb_build_object('id', id, 'identity', identity, 'kind', kind, 'endpoint', endpoint))
  from candidates where nullif(identity, '') is not null order by priority, updated_at desc, id limit 1
$$;

create function private.outbound_recipient(c public.conversations) returns text
language sql immutable security invoker set search_path = '' as $$
  select case when c.source = 'whatsapp' then coalesce(nullif(trim(c.customer_phone), ''), trim(c.customer_email))
    else trim(c.customer_email) end
$$;

create function public.save_native_reply_decision(
  p_draft uuid, p_team uuid, p_actor uuid, p_version timestamptz, p_action text, p_text text, p_reason text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  d public.reply_drafts;
  c public.conversations;
  j public.outbound_jobs;
  sender jsonb;
  recipient text;
  content text;
  now_at timestamptz := clock_timestamp();
begin
  if p_action is null or p_action not in ('approve','reject','auto')
    or (p_action = 'auto' and p_actor is not null)
    or (p_action <> 'auto' and not exists (
      select 1 from public.profiles where id = p_actor and team_id = p_team for share
    )) then return jsonb_build_object('error','forbidden'); end if;

  select * into d from public.reply_drafts where id = p_draft and team_id = p_team for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  select * into j from public.outbound_jobs where draft_id = d.id and team_id = d.team_id for update;
  if j.approved_revision is not null and p_action in ('approve','auto')
    and j.status <> 'cancelled' and (p_text is null or p_text = d.draft_text) then
    return jsonb_build_object('draft', to_jsonb(d), 'job', jsonb_build_object('id', j.id, 'status', j.status));
  end if;
  if d.updated_at is distinct from p_version or d.sent_at is not null or d.approval_status = 'sent'
    or (p_action = 'auto' and d.approval_status is distinct from 'pending') then return jsonb_build_object('error','stale_version'); end if;
  if j.id is not null and (j.status in ('claiming','sending','sent','failed','needs_review')
      or (j.approved_revision is null and j.status <> 'cancelled')) then
    return jsonb_build_object('error','delivery_requires_review');
  end if;
  select * into c from public.conversations
  where id = d.conversation_id and team_id = p_team and workspace_id is not null
    and (d.workspace_id is null or d.workspace_id = workspace_id)
    and exists (select 1 from public.workspaces w where w.id = conversations.workspace_id and w.team_id = p_team)
  for update;
  if not found then return jsonb_build_object('error','workspace_required'); end if;

  if p_action = 'reject' then
    if nullif(trim(p_reason), '') is null then return jsonb_build_object('error','rejection_reason_required'); end if;
    update public.outbound_jobs set status = 'cancelled', claim_token = null, lease_until = null where id = j.id;
    update public.reply_drafts set approval_status = 'rejected', rejected_at = now_at, rejection_reason = p_reason,
      approved_at = null, updated_at = now_at where id = d.id returning * into d;
    update public.conversations set status = 'rejected', updated_at = now_at where id = c.id and team_id = c.team_id;
    return jsonb_build_object('draft', to_jsonb(d));
  end if;

  content := coalesce(p_text, d.draft_text);
  if coalesce(length(trim(content)), 0) not between 1 and 50000 then return jsonb_build_object('error','invalid_draft'); end if;
  recipient := private.outbound_recipient(c);
  if recipient is null or length(recipient) > 320
    or (case when c.source in ('email','gmail') then recipient !~ '^[[:alnum:].!#$%&''*+/=?^_`{|}~-]+@([[:alnum:]][[:alnum:]-]*\.)+[[:alnum:]][[:alnum:]-]*$'
      else recipient !~ '^\+?[0-9]{1,64}$' end) then
    return jsonb_build_object('error','invalid_recipient');
  end if;
  sender := private.outbound_sender(c);
  if sender is null then return jsonb_build_object('error','sender_unavailable'); end if;

  update public.reply_drafts set approval_status = 'approved', approved_at = now_at, rejected_at = null,
    rejection_reason = null, draft_text = content, updated_at = now_at where id = d.id returning * into d;
  update public.conversations set status = 'approved', updated_at = now_at where id = c.id and team_id = c.team_id;
  insert into public.outbound_jobs (draft_id, team_id, workspace_id, conversation_id, channel, status, approved_revision, approval_actor)
  values (d.id, d.team_id, c.workspace_id, c.id, c.source, 'queued', gen_random_uuid(), p_actor)
  on conflict (draft_id) do update set status = 'queued', approved_revision = excluded.approved_revision,
    approval_actor = excluded.approval_actor, workspace_id = excluded.workspace_id, conversation_id = excluded.conversation_id,
    channel = excluded.channel, attempts = 0, claimed_at = null, claim_token = null, lease_until = null,
    available_at = now_at, dispatch_started_at = null, last_error = null
  where outbound_jobs.team_id = excluded.team_id and outbound_jobs.status = 'cancelled'
  returning * into j;
  if not found then raise exception 'Outbound job changed during approval'; end if;
  insert into private.outbound_approval_snapshots (job_id, recipient, sender, content_hash)
  values (j.id, recipient, sender, sha256(convert_to(content, 'UTF8')))
  on conflict (job_id) do update set recipient = excluded.recipient, sender = excluded.sender, content_hash = excluded.content_hash;
  return jsonb_build_object('draft', to_jsonb(d), 'job', jsonb_build_object('id', j.id, 'status', j.status));
end;
$$;

-- Serialize edits against approval, and protect queued or attempted content from direct edits.
create function private.guard_native_reply_draft() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.outbound_jobs j
    where j.draft_id = old.id and j.team_id = old.team_id and j.approved_revision is not null and j.status <> 'cancelled')
    and (tg_op = 'DELETE' or (new.team_id,new.workspace_id,new.conversation_id,new.draft_text)
      is distinct from (old.team_id,old.workspace_id,old.conversation_id,old.draft_text)
      or (current_user in ('anon','authenticated') and
        (new.approval_status,new.approved_at,new.sent_at) is distinct from (old.approval_status,old.approved_at,old.sent_at))) then
    raise exception 'Reply is locked by an outbound job';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.draft_text is distinct from old.draft_text then new.updated_at := clock_timestamp(); end if;
  return new;
end;
$$;
create trigger guard_native_reply_draft before update or delete on public.reply_drafts
for each row execute function private.guard_native_reply_draft();

create or replace function public.claim_next_outbound_job()
returns setof public.outbound_jobs language sql security invoker set search_path = '' as $$
  update public.outbound_jobs j set status = 'claiming', claimed_at = now()
  where j.id = (select o.id from public.outbound_jobs o where o.status = 'queued' and o.approved_revision is null
    order by o.created_at, o.id limit 1 for update skip locked)
  returning j.*;
$$;

create function public.claim_native_outbound() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare j public.outbound_jobs;
begin
  -- An expired dispatch may have reached the provider. It is excluded from all send claims.
  update public.outbound_jobs set status = 'needs_review', last_error = 'delivery_unknown', claim_token = null,
    lease_until = null, available_at = now() + interval '2 minutes'
  where id in (select id from public.outbound_jobs
    where approved_revision is not null and status = 'sending' and lease_until <= now()
    order by lease_until, id limit 20 for update skip locked);
  update public.outbound_jobs set status = 'failed', last_error = 'pre_dispatch_attempts_exhausted',
    claim_token = null, lease_until = null
  where id in (select id from public.outbound_jobs
    where approved_revision is not null and status = 'claiming' and lease_until <= now() and attempts >= 5
    order by lease_until, id limit 20 for update skip locked);

  update public.outbound_jobs set status = 'claiming', claim_token = gen_random_uuid(),
    claimed_at = now(), lease_until = now() + interval '2 minutes', attempts = attempts + 1
  where id = (select id from public.outbound_jobs
    where approved_revision is not null and attempts < 5 and available_at <= now()
      and (status = 'queued' or (status = 'claiming' and lease_until <= now()))
    order by available_at, id limit 1 for update skip locked)
  returning * into j;
  if not found then return null; end if;
  return to_jsonb(j) || (select jsonb_build_object('sender', sender, 'recipient', recipient)
    from private.outbound_approval_snapshots where job_id = j.id);
end;
$$;

create function public.begin_native_outbound(p_job uuid, p_token uuid, p_sender jsonb, p_recipient text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare d public.reply_drafts; c public.conversations; valid integer;
begin
  select draft.* into d from public.reply_drafts draft join public.outbound_jobs j
    on j.draft_id = draft.id and j.team_id = draft.team_id
  where j.id = p_job and j.status = 'claiming' and j.claim_token = p_token for share of draft;
  if not found then return false; end if;
  select * into c from public.conversations where id = d.conversation_id and team_id = d.team_id for share;

  update public.outbound_jobs j set status = 'sending', dispatch_started_at = clock_timestamp()
  from private.outbound_approval_snapshots s
  where j.id = p_job and s.job_id = j.id and j.claim_token = p_token and j.lease_until > clock_timestamp()
    and j.approved_revision is not null and j.status = 'claiming' and d.approval_status = 'approved' and d.sent_at is null
    and j.workspace_id = c.workspace_id and j.conversation_id = c.id and j.channel = c.source
    and s.content_hash = sha256(convert_to(d.draft_text, 'UTF8'))
    and s.recipient = p_recipient and s.recipient = private.outbound_recipient(c)
    and s.sender = p_sender and s.sender = private.outbound_sender(c);
  get diagnostics valid = row_count;
  return valid = 1;
end;
$$;

create function public.finish_native_outbound(p_job uuid, p_token uuid, p_outcome text, p_provider_id text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare j public.outbound_jobs;
begin
  perform 1 from public.reply_drafts d join public.outbound_jobs o
    on o.draft_id = d.id and o.team_id = d.team_id
  where o.id = p_job for update of d;
  select * into j from public.outbound_jobs where id = p_job and approved_revision is not null
    and claim_token = p_token and lease_until > clock_timestamp() for update;
  if not found or not (
    (j.status = 'claiming' and p_outcome in ('pre_dispatch_failure','approval_changed','retry'))
    or (j.status = 'sending' and p_outcome in ('sent','provider_rejected','delivery_unknown'))
    or (j.status = 'needs_review' and p_outcome in ('sent','reconciliation_pending'))
  ) then return false; end if;

  if p_outcome = 'sent' then
    update public.reply_drafts set approval_status = 'sent', sent_at = now(), updated_at = now(),
      provider_message_id = nullif(left(p_provider_id, 512), '') where id = j.draft_id and team_id = j.team_id;
    update public.conversations set status = 'replied', updated_at = now() where id = j.conversation_id
      and team_id = j.team_id and workspace_id = j.workspace_id;
  end if;
  update public.outbound_jobs set
    status = case when p_outcome = 'sent' then 'sent'
      when p_outcome in ('delivery_unknown','reconciliation_pending') then 'needs_review'
      when p_outcome = 'retry' and attempts < 5 then 'queued' else 'failed' end,
    sent_at = case when p_outcome = 'sent' then now() end,
    provider_message_id = case when p_outcome = 'sent' then nullif(left(p_provider_id, 512), '') end,
    last_error = case when p_outcome = 'reconciliation_pending' then 'delivery_unknown'
      when p_outcome <> 'sent' then p_outcome end,
    available_at = case when p_outcome = 'reconciliation_pending' then now() + interval '15 minutes'
      else now() + interval '2 minutes' * attempts end,
    claim_token = null, lease_until = null
  where id = j.id;
  return true;
end;
$$;

create function public.claim_native_outbound_reconciliation() returns jsonb
language sql security invoker set search_path = '' as $$
  with candidate as (
    select j.id from public.outbound_jobs j join private.outbound_approval_snapshots s on s.job_id = j.id
    where j.status = 'needs_review' and j.approved_revision is not null and s.sender->>'kind' = 'gmail'
      and j.available_at <= now() and coalesce(j.lease_until, '-infinity') <= now()
      and j.dispatch_started_at > now() - interval '1 day'
    order by j.available_at, j.id limit 1 for update of j skip locked
  ), claimed as (
    update public.outbound_jobs j set claim_token = gen_random_uuid(), lease_until = now() + interval '2 minutes'
    from candidate c where j.id = c.id returning j.*
  )
  select to_jsonb(c) || jsonb_build_object('sender', s.sender) from claimed c
  join private.outbound_approval_snapshots s on s.job_id = c.id
$$;

revoke all on function private.outbound_sender(public.conversations), private.outbound_recipient(public.conversations),
  private.guard_native_reply_draft(), public.save_native_reply_decision(uuid,uuid,uuid,timestamptz,text,text,text),
  public.claim_native_outbound(), public.begin_native_outbound(uuid,uuid,jsonb,text),
  public.finish_native_outbound(uuid,uuid,text,text), public.claim_native_outbound_reconciliation()
from public, anon, authenticated;
grant execute on function private.outbound_sender(public.conversations), private.outbound_recipient(public.conversations),
  public.save_native_reply_decision(uuid,uuid,uuid,timestamptz,text,text,text), public.claim_native_outbound(),
  public.begin_native_outbound(uuid,uuid,jsonb,text), public.finish_native_outbound(uuid,uuid,text,text),
  public.claim_native_outbound_reconciliation() to service_role;

create index scoped_inbound_events_outbound_conversation_idx
  on public.scoped_inbound_events (conversation_id) where conversation_id is not null;
create index scoped_inbound_events_held_outbound_idx
  on public.scoped_inbound_events (received_at, id) where held_outbound_intent->>'status' = 'held';

create function public.next_held_outbound_intent() returns jsonb
language sql security invoker set search_path = '' as $$
  select jsonb_build_object('event_id',e.id,'draft_id',d.id,'team_id',e.team_id)
  from public.scoped_inbound_events e join public.reply_drafts d
    on d.id::text = e.held_outbound_intent->>'draft_id'
    and d.team_id = e.team_id and d.workspace_id = e.workspace_id and d.conversation_id = e.conversation_id
  where e.held_outbound_intent->>'status' = 'held'
  order by e.received_at, e.id limit 1
$$;

create function public.settle_held_outbound_intent(p_event uuid,p_team uuid,p_draft uuid,p_status text)
returns void language sql security invoker set search_path = '' as $$
  update public.scoped_inbound_events
  set held_outbound_intent = jsonb_set(held_outbound_intent, '{status}', to_jsonb(p_status))
  where p_status in ('queued','review') and id = p_event and team_id = p_team
    and held_outbound_intent->>'draft_id' = p_draft::text and held_outbound_intent->>'status' = 'held'
$$;
revoke all on function public.next_held_outbound_intent(), public.settle_held_outbound_intent(uuid,uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.next_held_outbound_intent(), public.settle_held_outbound_intent(uuid,uuid,uuid,text)
  to service_role;
