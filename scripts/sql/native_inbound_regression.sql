-- Run on a fresh disposable Supabase database with migrations through 20261201040600.
\set ON_ERROR_STOP on
begin;

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  wa uuid := gen_random_uuid();
  wb uuid := gen_random_uuid();
  account_a text := gen_random_uuid()::text;
  account_b text := gen_random_uuid()::text;
  gmail uuid := gen_random_uuid();
  event_a uuid;
  event_b uuid;
  claim jsonb;
  expired uuid;
  token uuid;
  lead_a uuid;
  written jsonb;
  normalized jsonb := jsonb_build_object(
    'sender','123456','name','Fixture Sender','message','Can you tell me the price?', 'received_at', now()
  );
  classification jsonb := '{
    "action":"draft_reply", "intent":"pricing_request","urgency":"medium",
    "risk_type":"none", "risk_score":0.2, "confidence":0.96, "summary":"Asked for prices."
  }';
  draft jsonb := '{
    "text":"Thanks for your question.", "model":"fixture", "decision":"auto_send_low_risk_low_value",
    "approval_required":false
  }';
begin
  insert into public.teams (id, name) values (a, 'Native A'), (b, 'Native B');
  insert into public.workspaces (id,team_id,name,slug,workspace_type) values
    (wa,a,'Native A',wa::text,'team'),(wb,b,'Native B',wb::text,'team');
  insert into public.business_profiles (team_id,workspace_id,name,industry,ig_account_id,approval_mode) values
    (a,wa,'Native A','Fixture',account_a,'autopilot'),
    (b,wb,'Native B','Fixture',account_b,'approval_queue');

  begin
    perform public.record_scoped_inbound_event('instagram', 'missing-account', 'message-1', '{}');
    raise exception 'Unknown receiving account accepted';
  exception when no_data_found then
    null;
  end;

  event_a := public.record_scoped_inbound_event('instagram', account_a, 'message-1', '{}');
  if event_a is distinct from public.record_scoped_inbound_event('instagram', account_a, 'message-1', '{}') then
    raise exception 'Duplicate ingress was not deduplicated';
  end if;
  claim := public.claim_native_inbound(array['instagram'], event_a);
  expired := (claim->>'token')::uuid;
  if expired is null or public.claim_native_inbound(array['instagram'], event_a) is not null then
    raise exception 'Another dispatcher acquired an active lease';
  end if;
  update public.scoped_inbound_events set available_at = now() - interval '1 second',
    claim_expires_at = now() - interval '1 second' where id = event_a;
  token := (public.claim_native_inbound(array['instagram'], event_a)->>'token')::uuid;
  if token is null or token = expired or public.finish_native_intake(event_a, expired, normalized) then
    raise exception 'Expired intake lease accepted';
  end if;

  begin
    if not public.finish_native_intake(event_a, token, normalized) then
      raise exception 'Intake write failed';
    end if;
    raise exception using errcode = 'ZX001', message = 'Fixture rollback';
  exception when sqlstate 'ZX001' then
    null;
  end;
  if exists (select 1 from public.conversations where team_id = a) then
    raise exception 'An aborted intake left a conversation';
  end if;
  if not public.finish_native_intake(event_a, token, normalized) then raise exception 'Intake commit failed'; end if;
  if public.finish_native_intake(event_a, token, normalized) then raise exception 'Intake applied twice'; end if;
  claim := public.claim_native_inbound(array['instagram']);
  token := (claim->>'token')::uuid;
  if claim->>'stage' <> 'classify' or public.finish_native_classification(event_a, token, classification) is null then
    raise exception 'Intake did not request a classification';
  end if;
  if public.finish_native_classification(event_a, token, classification) is not null then
    raise exception 'Classification applied twice';
  end if;

  claim := public.claim_native_inbound(array['instagram']);
  token := (claim->>'token')::uuid;
  if claim->>'stage' <> 'draft' or not public.finish_native_draft(event_a, token, draft, claim->'policy') then
    raise exception 'Draft finalization failed';
  end if;
  if public.finish_native_draft(event_a, token, draft, claim->'policy') then raise exception 'Draft applied twice'; end if;
  select lead_id into strict lead_a from public.scoped_inbound_events
    where id = event_a and held_outbound_intent->>'status' = 'held';
  if (select count(*) from public.reply_drafts where lead_id = lead_a and approval_status = 'pending') <> 1
    or (select count(*) from public.followups where lead_id = lead_a) <> 1
    or exists (select 1 from public.outbound_jobs where team_id = a) then
    raise exception 'Wrong draft, follow-up or held-send effects';
  end if;

  event_b := public.record_scoped_inbound_event('instagram', account_b, 'message-1', '{}');
  if event_b is not distinct from event_a then raise exception 'Account identity mixed two teams'; end if;
  token := (public.claim_native_inbound(array['instagram'], event_b)->>'token')::uuid;
  if not public.finish_native_intake(event_b, token, normalized) then raise exception 'Second team intake failed'; end if;
  token := (public.claim_native_inbound(array['instagram'])->>'token')::uuid;
  if public.finish_native_classification(event_b, token, classification || '{"action":"schedule_followup"}') is null then
    raise exception 'Schedule follow-up decision failed';
  end if;
  if (select count(*) from public.leads where team_id = b and id <> lead_a) <> 1
    or (select count(*) from public.followups where team_id = b) <> 1 then
    raise exception 'Classification effects crossed teams';
  end if;

  event_a := public.record_scoped_inbound_event('instagram', account_a, 'message-2', '{}');
  token := (public.claim_native_inbound(array['instagram'], event_a)->>'token')::uuid;
  -- Read the committed stage in a new statement. SQL may evaluate an EXISTS
  -- subquery before the volatile function in the same boolean expression.
  if not public.finish_native_intake(event_a, token, normalized) then raise exception 'Append intake failed'; end if;
  if not exists (select 1 from public.scoped_inbound_events where id = event_a and lead_id = lead_a) then
    raise exception 'Existing lead was not appended to';
  end if;
  token := (public.claim_native_inbound(array['instagram'])->>'token')::uuid;
  if (public.finish_native_classification(event_a, token, classification) is null) then raise exception 'Append classify failed'; end if;
  claim := public.claim_native_inbound(array['instagram']);
  update public.business_profiles set approval_mode = 'approval_queue' where team_id = a;
  if not public.finish_native_draft(event_a, (claim->>'token')::uuid, draft, claim->'policy')
    then raise exception 'Append draft failed'; end if;
  if exists (select 1 from public.scoped_inbound_events where id = event_a and held_outbound_intent is not null)
    then raise exception 'A policy change still allowed an auto-send intent'; end if;

  insert into public.gmail_credentials (id,team_id,workspace_id,credential_type,status,email_address,imap_username,imap_password_encrypted)
  values (gmail,a,wa,'oauth','connected','fixture@example.test','fixture','fixture');
  claim := public.claim_native_gmail_sync();
  token := (claim->>'claim_token')::uuid;
  if token is null or public.claim_native_gmail_sync() is not null then raise exception 'Gmail lease failed'; end if;
  if not public.checkpoint_native_gmail_page(gmail, token, '["gmail-1","gmail-2"]', 'page-two') then
    raise exception 'Gmail page checkpoint failed';
  end if;

  written := public.record_native_gmail_message(gmail, token, 'gmail-1', '{}');
  if written->>'event_id' is null or public.release_native_gmail_sync(gmail, token, 'page_done')
    or (select remaining from public.native_gmail_sync where credential_id = gmail) <> '["gmail-2"]'::jsonb then
    raise exception 'Gmail cursor advanced before all messages were recorded';
  end if;
  if not public.release_native_gmail_sync(gmail, token, 'yielded') then raise exception 'Gmail yield failed'; end if;
  token := (public.claim_native_gmail_sync()->>'claim_token')::uuid;
  if token is null or public.record_native_gmail_message(gmail, token, 'gmail-2', '{}')->>'event_id' is null
    or not public.release_native_gmail_sync(gmail, token, 'page_done') then
    raise exception 'Gmail did not resume the interrupted page';
  end if;
  if (select page_token from public.native_gmail_sync where credential_id = gmail) <> 'page-two'
    or (select count(*) from public.scoped_inbound_events where receiving_account_id = gmail::text) <> 2 then
    raise exception 'Gmail resume lost or duplicated events';
  end if;

  if has_function_privilege('authenticated','public.claim_native_inbound(text[],uuid)','execute')
    or has_function_privilege('anon','public.claim_native_gmail_sync(uuid[])','execute') then
    raise exception 'Worker RPC is callable by browser roles';
  end if;
end;
$$;

rollback;
