create table private.post_creative_requests (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null,
  operation text not null,
  request_id uuid not null,
  input_hash text not null,
  lease_token uuid not null default gen_random_uuid(),
  response jsonb,
  expires_at timestamptz not null default now()+interval '24 hours',
  primary key (organization_id,actor_id,operation,request_id)
);
alter table private.post_creative_requests enable row level security;
grant select,insert,update,delete on private.post_creative_requests to service_role;
create index post_creative_expiration_idx on private.post_creative_requests (expires_at);

create function public.claim_post_creative_request(
  p_org uuid,p_actor uuid,p_operation text,p_request uuid,p_hash text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r private.post_creative_requests;
begin
  if p_org is null or p_actor is null or p_request is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
    or p_operation is null or p_operation not in ('generate-image','edit-image','generate-captions','vision-caption','enhance-caption')
  then return jsonb_build_object('status','invalid'); end if;
  if coalesce(
    (select organization_id from public.user_profiles where id=p_actor),
    (select t.organization_id from public.teams t join public.profiles u on u.team_id=t.id where u.id=p_actor),
    (select t.organization_id from public.teams t join public.workspace_members m on m.team_id=t.id
      where m.user_id=p_actor order by t.id limit 1),
    (select organization_id from public.teams where owner_id=p_actor order by id limit 1)
  ) is distinct from p_org then return jsonb_build_object('status','forbidden'); end if;

  delete from private.post_creative_requests expired where (expired.organization_id,expired.actor_id,expired.operation,expired.request_id) in (
    select organization_id,actor_id,operation,request_id from private.post_creative_requests
    where expires_at <= now() order by expires_at limit 50 for update skip locked
  );

  insert into private.post_creative_requests(organization_id,actor_id,operation,request_id,input_hash)
    values (p_org,p_actor,p_operation,p_request,p_hash)
  on conflict (organization_id,actor_id,operation,request_id) do nothing returning * into r;
  if found then return jsonb_build_object('status','claimed','token',r.lease_token); end if;

  select * into r from private.post_creative_requests
    where organization_id=p_org and actor_id=p_actor and operation=p_operation and request_id=p_request;
  if not found then return jsonb_build_object('status','processing'); end if;
  if r.input_hash <> p_hash then return jsonb_build_object('status','conflict'); end if;
  if r.response is null then return jsonb_build_object('status','processing'); end if;
  return jsonb_build_object('status','completed','response',r.response);
end;
$$;

create function public.finish_post_creative_request(
  p_org uuid,p_actor uuid,p_operation text,p_request uuid,p_token uuid,p_response jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if coalesce(octet_length(p_response::text),0) not between 1 and 65536 then return false; end if;
  update private.post_creative_requests set response=p_response where organization_id=p_org and actor_id=p_actor
    and operation=p_operation and request_id=p_request and lease_token=p_token and expires_at>now() and response is null;
  get diagnostics changed = row_count;
  return changed=1;
end;
$$;

revoke all on function public.claim_post_creative_request(uuid,uuid,text,uuid,text),
  public.finish_post_creative_request(uuid,uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.claim_post_creative_request(uuid,uuid,text,uuid,text),
  public.finish_post_creative_request(uuid,uuid,text,uuid,uuid,jsonb) to service_role;
