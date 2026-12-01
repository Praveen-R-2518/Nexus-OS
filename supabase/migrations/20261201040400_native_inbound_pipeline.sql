alter table public.scoped_inbound_events
  add column stage text not null default 'intake' check (stage in ('intake', 'classify', 'draft')),
  add column conversation_id uuid references public.conversations(id) on delete set null,
  add column lead_id uuid references public.leads(id) on delete set null,
  add column draft_id uuid references public.reply_drafts(id) on delete set null,
  add column accepted_classification jsonb,
  add column draft_version jsonb,
  add column held_outbound_intent jsonb,
  add column last_error text;

alter table public.leads add column inbound_account_id text, add column inbound_channel text;

create function private.guard_native_lead_binding()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'Inbound lead binding is service-managed' using errcode = '42501';
end;
$$;

revoke all on function private.guard_native_lead_binding() from public, anon, authenticated;
create trigger guard_native_lead_binding_insert
before insert on public.leads for each row
when (current_user in ('anon', 'authenticated')
  and (new.inbound_account_id is not null or new.inbound_channel is not null))
execute function private.guard_native_lead_binding();
create trigger guard_native_lead_binding_update
before update of inbound_account_id, inbound_channel on public.leads for each row
when (current_user in ('anon', 'authenticated')
  and (new.inbound_account_id is distinct from old.inbound_account_id
    or new.inbound_channel is distinct from old.inbound_channel))
execute function private.guard_native_lead_binding();

create index scoped_inbound_events_due_idx on public.scoped_inbound_events (available_at, id)
  where status in ('received', 'processing');
create index leads_native_sender_idx
  on public.leads (team_id, workspace_id, inbound_channel, inbound_account_id, customer_email)
  where status in ('new', 'in_progress') and inbound_account_id is not null;

create function private.native_account_matches(e public.scoped_inbound_events)
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select count(*) = 1
    and coalesce(bool_and(a.team_id = (e).team_id and a.workspace_id is not distinct from (e).workspace_id), false)
    and ((e).workspace_id is null or exists (
      select 1 from public.workspaces w where w.id = (e).workspace_id and w.team_id = (e).team_id
    ))
  from private.resolve_inbound_account((e).channel, (e).receiving_account_id) a;
$$;

create function private.native_draft_policy(e public.scoped_inbound_events)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'approval_mode', p.approval_mode, 'high_value_threshold', p.high_value_threshold,
    'high_risk_score', p.high_risk_score, 'estimated_value', l.estimated_value,
    'risk_type', l.risk_type, 'risk_score', l.risk_score, 'confidence', l.confidence,
    'latest_conversation', l.conversation_id = (e).conversation_id
  )
  from public.leads l
  join public.business_profiles p
    on p.team_id = l.team_id and p.workspace_id is not distinct from l.workspace_id
  where l.id = (e).lead_id and l.team_id = (e).team_id and l.workspace_id is not distinct from (e).workspace_id
  order by p.id limit 1;
$$;

create function public.claim_native_inbound(p_channels text[], p_event_id uuid default null)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  e public.scoped_inbound_events;
  c public.conversations;
  v_has_profile boolean;
  v_now timestamptz := clock_timestamp();
begin
  select s.* into e
  from public.scoped_inbound_events s
  where s.channel = any(p_channels) and s.status in ('received', 'processing')
    and s.available_at <= v_now
    and (p_event_id is null or (s.id = p_event_id and s.stage = 'intake'))
  order by s.available_at, s.id limit 1 for update skip locked;
  if not found then return null; end if;

  if e.attempts >= 5 or not private.native_account_matches(e) then
    update public.scoped_inbound_events
    set status = 'failed', claim_token = null, claim_expires_at = null,
        last_error = case when e.attempts >= 5 then 'attempts_exhausted' else 'account_unavailable' end
    where id = e.id;
    return jsonb_build_object('parked', true);
  end if;

  update public.scoped_inbound_events
  set status = 'processing', claim_token = gen_random_uuid(),
      claim_expires_at = v_now + interval '2 minutes',
      available_at = v_now + interval '2 minutes', attempts = attempts + 1
  where id = e.id returning * into e;
  if e.stage <> 'intake' then
    select * into c from public.conversations
    where id = e.conversation_id and team_id = e.team_id and workspace_id is not distinct from e.workspace_id;
  end if;
  select exists (
    select 1 from public.business_profiles p
    where p.team_id = e.team_id and p.workspace_id is not distinct from e.workspace_id
  ) into v_has_profile;
  return jsonb_build_object(
    'id', e.id, 'token', e.claim_token, 'stage', e.stage, 'team_id', e.team_id,
    'workspace_id', e.workspace_id, 'channel', e.channel, 'received_at', e.received_at,
    'payload', case when e.stage = 'intake' then e.raw_payload end,
    'conversation', case when c.id is not null then jsonb_build_object(
      'id', c.id, 'customer_name', c.customer_name, 'message', c.message, 'channel', c.channel
    ) end,
    'profile_exists', v_has_profile, 'classification', e.accepted_classification,
    'policy', case when e.stage = 'draft' then private.native_draft_policy(e) end
  );
end;
$$;

create function private.lock_native_stage(p_id uuid, p_token uuid, p_stage text)
returns public.scoped_inbound_events
language plpgsql security invoker set search_path = ''
as $$
declare
  e public.scoped_inbound_events;
begin
  select * into e from public.scoped_inbound_events s
  where s.id = p_id and s.claim_token = p_token and s.stage = p_stage
    and s.status = 'processing' and s.claim_expires_at > clock_timestamp()
  for update;
  if not found or not private.native_account_matches(e) then return null; end if;
  return e;
end;
$$;

create function public.retry_native_inbound(p_id uuid, p_token uuid, p_error text)
returns boolean
language sql security invoker set search_path = ''
as $$
  with changed as (
    update public.scoped_inbound_events
    set status = case when attempts >= 5 then 'failed' else 'received' end,
        available_at = clock_timestamp() + interval '1 minute' * power(2, least(attempts, 5)),
        last_error = left(p_error, 80), claim_token = null, claim_expires_at = null
    where id = p_id and claim_token = p_token and status = 'processing'
      and claim_expires_at > clock_timestamp()
    returning id
  )
  select exists (select 1 from changed);
$$;

create function private.find_native_lead(e public.scoped_inbound_events, p_sender text)
returns uuid
language sql stable security invoker set search_path = ''
as $$
  select l.id from public.leads l
  left join public.conversations c on c.id = l.conversation_id and c.team_id = l.team_id
    and c.workspace_id is not distinct from l.workspace_id
  cross join lateral (
    select case when jsonb_typeof(c.raw_payload->'body') = 'object'
      then c.raw_payload->'body' else c.raw_payload end as payload
  ) saved
  where l.team_id = (e).team_id and l.workspace_id is not distinct from (e).workspace_id
    and l.status in ('new', 'in_progress')
    and case when (e).channel in ('gmail', 'email') then lower(l.customer_email) else l.customer_email end = p_sender
    and (
      (l.inbound_channel = (e).channel and l.inbound_account_id = (e).receiving_account_id)
      or (
        l.inbound_account_id is null and c.source = (e).channel and case (e).channel
          when 'facebook' then coalesce(saved.payload #>> '{entry,0,id}',
            saved.payload #>> '{entry,0,messaging,0,recipient,id}') = (e).receiving_account_id
          when 'instagram' then coalesce(saved.payload #>> '{entry,0,messaging,0,recipient,id}',
            saved.payload #>> '{entry,0,id}') = (e).receiving_account_id
          when 'whatsapp' then saved.payload #>> '{entry,0,changes,0,value,metadata,phone_number_id}'
            = (e).receiving_account_id
          when 'gmail' then exists (
            select 1 from public.gmail_credentials g
            where g.id::text = (e).receiving_account_id
              and lower(g.email_address) = lower(coalesce(saved.payload->>'to', saved.payload #>> '{headers,to}'))
              and not exists (
                select 1 from public.gmail_credentials other where other.id <> g.id
                  and other.workspace_id = g.workspace_id and other.credential_type = 'oauth'
                  and lower(other.email_address) = lower(g.email_address)
              )
          )
          else false end
      )
    )
  order by (l.inbound_account_id is not null) desc, l.updated_at desc, l.id limit 1;
$$;

create function public.finish_native_intake(p_id uuid, p_token uuid, p_message jsonb)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  e public.scoped_inbound_events;
  v_conversation uuid;
  v_lead uuid;
  v_sender text := p_message->>'sender';
begin
  e := private.lock_native_stage(p_id, p_token, 'intake');
  if e.id is null then return false; end if;
  if p_message is not null then
    if nullif(v_sender, '') is null or length(v_sender) > 320
      or coalesce(length(p_message->>'message'), 0) not between 1 and 20000 then
      raise exception 'Invalid normalized intake';
    end if;
    v_lead := private.find_native_lead(e, v_sender);
    insert into public.conversations (
      team_id, workspace_id, source, channel, customer_name, customer_email, customer_phone,
      message, received_at, status, external_thread_id, external_permalink, raw_payload
    ) values (
      e.team_id, e.workspace_id, e.channel, case when e.channel = 'gmail' then 'email' else e.channel end,
      left(coalesce(p_message->>'name', ''), 250), v_sender,
      case when e.channel = 'whatsapp' then v_sender end, p_message->>'message',
      coalesce((p_message->>'received_at')::timestamptz, e.received_at), 'unread',
      left(p_message->>'thread_id', 1024), left(p_message->>'permalink', 2048),
      e.raw_payload || jsonb_build_object('lead_hint', v_lead, 'ingest_source', e.channel)
    ) returning id into v_conversation;
    update public.leads set updated_at = clock_timestamp() where id = v_lead
      and team_id = e.team_id and workspace_id is not distinct from e.workspace_id;
  end if;

  update public.scoped_inbound_events set
    conversation_id = v_conversation, lead_id = v_lead,
    stage = case when p_message is null then 'intake' else 'classify' end,
    status = case when p_message is null then 'processed' else 'received' end,
    processed_at = case when p_message is null then clock_timestamp() end,
    claim_token = null, claim_expires_at = null, attempts = 0, available_at = clock_timestamp(), last_error = null
  where id = e.id;
  return true;
end;
$$;

create function public.finish_native_classification(p_id uuid, p_token uuid, p_result jsonb)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  e public.scoped_inbound_events;
  c public.conversations;
  v_lead uuid;
  v_action text := p_result->>'action';
  v_manual boolean := coalesce((p_result->>'manual_only')::boolean, false);
  v_draft boolean;
  v_created boolean;
begin
  e := private.lock_native_stage(p_id, p_token, 'classify');
  if e.id is null then return null; end if;
  if v_action is null or v_action not in ('draft_reply', 'request_approval', 'escalate_to_founder', 'schedule_followup') then
    raise exception 'Invalid classification action';
  end if;
  select * into strict c from public.conversations
  where id = e.conversation_id and team_id = e.team_id and workspace_id is not distinct from e.workspace_id;
  v_draft := v_action <> 'schedule_followup' and not v_manual;

  -- Serialize create-or-append decisions for the same account and sender.
  perform pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array(e.team_id, e.workspace_id, e.channel, e.receiving_account_id, c.customer_email)::text, 0
  ));
  v_lead := private.find_native_lead(e, c.customer_email);
  v_created := v_lead is null;
  if v_created then
    insert into public.leads (
      team_id, workspace_id, conversation_id, customer_name, customer_email, inbound_channel, inbound_account_id,
      intent, urgency, risk_type, risk_score, next_action, confidence
    ) values (
      e.team_id, e.workspace_id, c.id, c.customer_name, c.customer_email, e.channel, e.receiving_account_id,
      p_result->>'intent', p_result->>'urgency', p_result->>'risk_type',
      (p_result->>'risk_score')::numeric, v_action, (p_result->>'confidence')::numeric
    ) returning id into v_lead;
  else
    update public.leads l set conversation_id = c.id, customer_name = c.customer_name,
      inbound_channel = e.channel, inbound_account_id = e.receiving_account_id,
      intent = p_result->>'intent', urgency = p_result->>'urgency', risk_type = p_result->>'risk_type',
      risk_score = (p_result->>'risk_score')::numeric, next_action = v_action,
      confidence = (p_result->>'confidence')::numeric, updated_at = clock_timestamp()
    where l.id = v_lead and l.team_id = e.team_id and l.workspace_id is not distinct from e.workspace_id
      and not exists (
        select 1 from public.conversations prior where prior.id = l.conversation_id
          and prior.team_id = e.team_id and prior.workspace_id is not distinct from e.workspace_id
          and (prior.received_at, prior.created_at) > (c.received_at, c.created_at)
      );
  end if;

  update public.conversations set classification = p_result
  where id = c.id and team_id = e.team_id and workspace_id is not distinct from e.workspace_id;

  if v_action = 'schedule_followup' and not v_manual then
    insert into public.followups (team_id, workspace_id, lead_id, conversation_id, scheduled_for, action, message, status)
    values (e.team_id, e.workspace_id, v_lead, c.id, clock_timestamp() + interval '48 hours',
      'Follow up on inbound conversation', coalesce(nullif(p_result->>'summary', ''), 'Follow up on inbound conversation'), 'pending');
  end if;

  update public.scoped_inbound_events set
    lead_id = v_lead, accepted_classification = p_result, stage = case when v_draft then 'draft' else 'classify' end,
    status = case when v_draft then 'received' else 'processed' end,
    processed_at = case when not v_draft then clock_timestamp() end,
    claim_token = null, claim_expires_at = null, attempts = 0, available_at = clock_timestamp(),
    last_error = case when v_manual then p_result->>'reason' end
  where id = e.id;
  return jsonb_build_object('new_lead', v_created);
end;
$$;

create function public.finish_native_draft(p_id uuid, p_token uuid, p_result jsonb, p_policy jsonb)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  e public.scoped_inbound_events;
  v_lead public.leads;
  v_draft uuid;
  v_policy jsonb;
  v_intent jsonb;
  v_text text := p_result->>'text';
begin
  e := private.lock_native_stage(p_id, p_token, 'draft');
  if e.id is null then return false; end if;
  if coalesce(length(v_text), 0) not between 1 and 20000 then raise exception 'Invalid draft'; end if;

  select * into strict v_lead from public.leads
  where id = e.lead_id and team_id = e.team_id and workspace_id is not distinct from e.workspace_id for update;
  perform bp.id from public.business_profiles bp
  where bp.team_id = e.team_id and bp.workspace_id is not distinct from e.workspace_id
  order by bp.id limit 1 for share;
  v_policy := private.native_draft_policy(e);

  insert into public.reply_drafts (team_id, workspace_id, lead_id, conversation_id, draft_text, confidence, approval_status)
  values (e.team_id, e.workspace_id, e.lead_id, e.conversation_id, v_text,
    (e.accepted_classification->>'confidence')::numeric, 'pending') returning id into v_draft;

  if v_lead.conversation_id = e.conversation_id then
    update public.leads set next_action = 'awaiting_approval', updated_at = clock_timestamp()
    where id = v_lead.id and team_id = e.team_id and workspace_id is not distinct from e.workspace_id;
    insert into public.followups (team_id, workspace_id, lead_id, conversation_id, scheduled_for, action, message, status)
    values (e.team_id, e.workspace_id, e.lead_id, e.conversation_id, clock_timestamp() + interval '48 hours',
      'Follow up on drafted reply', 'Follow up if no response arrives after the reply is drafted.', 'pending');
  end if;

  -- Hold even an authorized intent until the recoverable sender owns this path.
  if e.workspace_id is not null and p_result->>'decision' = 'auto_send_low_risk_low_value'
    and p_policy is not null and p_policy = v_policy
    and v_policy->>'approval_mode' = 'autopilot' and v_policy->>'latest_conversation' = 'true'
    and e.accepted_classification->>'action' = 'draft_reply'
    and p_result->>'approval_required' = 'false' then
    v_intent := jsonb_build_object('status', 'held', 'draft_id', v_draft,
      'conversation_id', e.conversation_id, 'version', 1, 'decision', p_result->>'decision');
  end if;

  update public.scoped_inbound_events set draft_id = v_draft,
    draft_version = jsonb_build_object('version', 1, 'model', p_result->>'model', 'text', v_text,
      'decision', case when v_intent is null then 'manual_review' else p_result->>'decision' end),
    held_outbound_intent = v_intent,
    status = 'processed', processed_at = clock_timestamp(), claim_token = null, claim_expires_at = null,
    attempts = 0, available_at = clock_timestamp(), last_error = null
  where id = e.id;
  return true;
end;
$$;

revoke all on function private.native_account_matches(public.scoped_inbound_events),
  private.native_draft_policy(public.scoped_inbound_events), private.lock_native_stage(uuid,uuid,text),
  private.find_native_lead(public.scoped_inbound_events,text), public.claim_native_inbound(text[],uuid),
  public.retry_native_inbound(uuid,uuid,text), public.finish_native_intake(uuid,uuid,jsonb),
  public.finish_native_classification(uuid,uuid,jsonb), public.finish_native_draft(uuid,uuid,jsonb,jsonb)
from public, anon, authenticated;
grant execute on function private.native_account_matches(public.scoped_inbound_events),
  private.native_draft_policy(public.scoped_inbound_events), private.lock_native_stage(uuid,uuid,text),
  private.find_native_lead(public.scoped_inbound_events,text), public.claim_native_inbound(text[],uuid),
  public.retry_native_inbound(uuid,uuid,text), public.finish_native_intake(uuid,uuid,jsonb),
  public.finish_native_classification(uuid,uuid,jsonb), public.finish_native_draft(uuid,uuid,jsonb,jsonb)
to service_role;
