-- History is terminal at insertion. It never enters either the intake or AI queues.
-- A concurrent live poll and a repeated import share one receiving-account identity.
alter table public.scoped_inbound_events
  add column historical boolean not null default false,
  add constraint historical_email_is_terminal check (
    not historical or (channel in ('gmail','email') and status = 'processed'
      and stage = 'intake' and lead_id is null and draft_id is null and held_outbound_intent is null)
  );

create function public.archive_historical_email(
  p_account uuid, p_team uuid, p_workspace uuid, p_channel text,
  p_provider_id text, p_payload jsonb, p_normalized jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  v_event uuid;
  v_conversation uuid;
  v_sender text := p_normalized->>'sender';
begin
  if p_channel is null or p_channel not in ('gmail','email')
    or coalesce(length(p_provider_id),0) not between 1 and 1024
    or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Invalid historical email';
  end if;
  perform 1 from public.gmail_credentials g join public.workspaces w
    on w.id = g.workspace_id and w.team_id = g.team_id
  where g.id = p_account and g.team_id = p_team and g.workspace_id = p_workspace
    and g.status = 'connected' and g.sync_enabled
    and g.credential_type = case when p_channel = 'gmail' then 'oauth' else 'imap' end
    and lower(g.email_address) = lower(p_payload->>'to')
  for share of g;
  if not found then raise exception 'Mailbox unavailable'; end if;

  -- A reconnect can import a message already handled by the old owner.
  -- Only trust a legacy match for this tenant and receiving address.
  if exists (
    select 1 from public.inbound_events old
    where old.platform = 'gmail' and old.external_message_id = p_payload #>> '{headers,message-id}'
      and old.team_id = p_team and old.workspace_id = p_workspace
      and old.raw_payload->>'__source' = p_channel
      and lower(old.raw_payload->>'to') = lower(p_payload->>'to')
  ) then return false; end if;

  insert into public.scoped_inbound_events (
    team_id, workspace_id, channel, receiving_account_id, provider_event_id,
    historical, raw_payload, status, processed_at
  ) values (p_team, p_workspace, p_channel, p_account::text, p_provider_id,
    true, p_payload, 'processed', clock_timestamp())
  on conflict (team_id, channel, receiving_account_id, provider_event_id) do nothing
  returning id into v_event;
  -- Never change a live event's ownership or replay a previously filtered message.
  if v_event is null or p_normalized is null then return false; end if;
  if coalesce(length(v_sender),0) not between 1 and 320
    or coalesce(length(p_normalized->>'message'),0) not between 1 and 20000 then
    raise exception 'Invalid normalized historical email';
  end if;
  insert into public.conversations (
    team_id, workspace_id, source, channel, customer_name, customer_email, message,
    received_at, status, external_thread_id, external_permalink, raw_payload
  ) values (
    p_team, p_workspace, p_channel, 'email', left(coalesce(p_normalized->>'name',''),250),
    v_sender, p_normalized->>'message', (p_normalized->>'received_at')::timestamptz,
    'unread', left(p_normalized->>'thread_id',1024), left(p_normalized->>'permalink',2048),
    p_payload || jsonb_build_object('ingest_source',p_channel,'historical',true)
  ) returning id into v_conversation;
  update public.scoped_inbound_events set conversation_id = v_conversation where id = v_event;
  return true;
end;
$$;

-- Pause imports while upgrading. Deny old workers the former four-argument
-- enqueue operation, even if an earlier app version is still running.
revoke execute on function public.record_native_gmail_import(uuid,uuid,text,jsonb) from service_role;

create function public.record_native_gmail_import(
  p_job uuid, p_token uuid, p_message text, p_payload jsonb, p_normalized jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare j public.gmail_backfill_jobs;
begin
  select b.* into j from public.gmail_backfill_jobs b
  join public.gmail_credentials c on c.id = b.credential_id and c.workspace_id = b.workspace_id
    and c.team_id = b.team_id and lower(c.email_address) = b.account_email
    and c.status = 'connected' and c.credential_type = 'oauth' and c.sync_enabled
  where b.id = p_job and b.claim_token = p_token and b.lease_until > clock_timestamp()
    and b.remaining->>0 = p_message
  for update of b for share of c;
  if not found then return false; end if;
  if p_payload is not null then
    perform public.archive_historical_email(j.credential_id, j.team_id, j.workspace_id,
      'gmail', p_message, p_payload, p_normalized);
  end if;
  update public.gmail_backfill_jobs set remaining = remaining - 0,
    messages_fetched = messages_fetched + 1
  where id = j.id;
  return true;
end;
$$;

revoke all on function public.archive_historical_email(uuid,uuid,uuid,text,text,jsonb,jsonb),
  public.record_native_gmail_import(uuid,uuid,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.archive_historical_email(uuid,uuid,uuid,text,text,jsonb,jsonb),
  public.record_native_gmail_import(uuid,uuid,text,jsonb,jsonb) to service_role;
