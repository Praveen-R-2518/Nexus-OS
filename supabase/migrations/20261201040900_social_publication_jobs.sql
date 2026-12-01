alter table public.social_posts add column publication_version uuid not null default gen_random_uuid(),
  add column native_publication_owner boolean not null default false;
alter table public.social_credentials add column publication_account_version uuid not null default gen_random_uuid();

create table public.social_publication_jobs (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  post_version uuid not null,
  platform text not null check (platform in ('facebook','instagram','x','linkedin')),
  credential_id uuid not null,
  account_version uuid not null,
  media_path text not null,
  media_object_id uuid not null,
  media_version text not null,
  caption jsonb,
  description text,
  available_at timestamptz not null,
  status text not null default 'queued' check (status in ('queued','claimed','publishing','published','failed','needs_review')),
  attempts integer not null default 0,
  claim_token uuid,
  lease_until timestamptz,
  provider_post_id text,
  last_error text,
  completed_at timestamptz,
  unique (post_id,post_version,platform)
);
alter table public.social_publication_jobs enable row level security;
revoke all on public.social_publication_jobs from public, anon, authenticated;
grant select, insert, update on public.social_publication_jobs to service_role;
create index social_publication_jobs_due_idx on public.social_publication_jobs (platform, available_at, id)
  where status in ('queued','claimed','publishing');
create index social_posts_native_due_idx on public.social_posts (scheduled_at,id) where status = 'scheduled';

create function private.guard_publication_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare protected boolean; any_job boolean;
begin
  select count(*) > 0, coalesce(bool_or(status <> 'failed'), false)
    into any_job, protected from public.social_publication_jobs
  where post_id = old.id and post_version = old.publication_version;
  if tg_op = 'DELETE' then
    if protected then raise exception 'Post has an active or completed publication'; end if;
    return old;
  end if;

  if (new.organization_id,new.media_url,new.captions,new.platforms,new.user_description,new.scheduled_at)
    is distinct from (old.organization_id,old.media_url,old.captions,old.platforms,old.user_description,old.scheduled_at)
    or (new.status in ('draft','scheduled') and new.status is distinct from old.status) then
    if protected then raise exception 'Post has an active or completed publication'; end if;
    new.publication_version := gen_random_uuid();
  else
    new.publication_version := old.publication_version;
  end if;
  if current_setting('role', true) in ('anon','authenticated') then
    new.native_publication_owner := old.native_publication_owner;
    if protected and (new.approval_status,new.approved_at,new.approved_by)
      is distinct from (old.approval_status,old.approved_at,old.approved_by) then
      raise exception 'Post approval is locked by its publication jobs';
    end if;
  end if;
  if any_job and current_setting('role', true) in ('anon','authenticated') and new.status is distinct from old.status
    and new.status not in ('draft','scheduled') then raise exception 'Publication status is worker-owned'; end if;
  return new;
end;
$$;

create trigger guard_publication_version before update or delete on public.social_posts
for each row execute function private.guard_publication_version();

create function private.rotate_publication_account_version() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.publication_account_version := old.publication_account_version;
  if (new.organization_id,new.platform,new.access_token,new.access_token_encrypted,new.refresh_token,new.refresh_token_encrypted)
    is distinct from (old.organization_id,old.platform,old.access_token,old.access_token_encrypted,old.refresh_token,old.refresh_token_encrypted)
  then new.publication_account_version := gen_random_uuid(); end if;
  return new;
end;
$$;
create trigger rotate_publication_account_version before update on public.social_credentials
for each row execute function private.rotate_publication_account_version();

create function private.social_media_version(o storage.objects) returns text
language sql stable security invoker set search_path = '' as $$
  select coalesce(to_jsonb(o)->>'version', md5(jsonb_build_array(o.updated_at, o.metadata)::text))
$$;

create function public.enqueue_social_publication(p_post uuid, p_org uuid, p_actor uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  p public.social_posts;
  media storage.objects;
  n integer;
begin
  -- Match the organization bridge used by the manual API.
  if p_actor is not null and coalesce(
    (select organization_id from public.user_profiles where id = p_actor),
    (select t.organization_id from public.teams t join public.profiles u on u.team_id = t.id where u.id = p_actor),
    (select t.organization_id from public.teams t join public.workspace_members m on m.team_id = t.id
      where m.user_id = p_actor order by t.id limit 1),
    (select organization_id from public.teams where owner_id = p_actor order by id limit 1)
  ) is distinct from p_org then return jsonb_build_object('error','not_found'); end if;
  select * into p from public.social_posts where id = p_post and organization_id = p_org for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if p.approval_status = 'rejected' then return jsonb_build_object('error','rejected'); end if;
  if p_actor is null and (p.status <> 'scheduled' or p.scheduled_at is null or p.scheduled_at > now()
    or (p.approved_at is null and p.approval_status is distinct from 'approved')) then
    return jsonb_build_object('error','not_due');
  end if;
  if p.status = 'published' then return jsonb_build_object('error','published'); end if;
  if p.status = 'publishing' then
    if exists (select 1 from public.social_publication_jobs where post_id = p.id and post_version = p.publication_version) then
      return jsonb_build_object('status','publishing');
    end if;
    return jsonb_build_object('error','legacy_in_flight');
  end if;
  if p.status = 'failed' and not exists (select 1 from public.social_publication_jobs j
      where j.post_id = p.id and j.post_version = p.publication_version and j.status = 'failed')
  then return jsonb_build_object('error','delivery_requires_review'); end if;
  if p.status not in ('draft','scheduled','failed') then return jsonb_build_object('error','unavailable'); end if;

  if coalesce(cardinality(p.platforms),0) not between 1 and 4 or exists (
    select 1 from unnest(p.platforms) platform where platform is null or platform not in ('facebook','instagram','x','linkedin')
  ) then return jsonb_build_object('error','invalid_platforms'); end if;
  if p.media_url is null or p.media_url !~ ('^' || p.organization_id::text || '/[A-Za-z0-9_./-]+$')
    or p.media_url ~ '(^|/)\.{1,2}(/|$)' then return jsonb_build_object('error','invalid_media'); end if;
  select * into media from storage.objects where bucket_id = 'post-media' and name = p.media_url;
  if not found then return jsonb_build_object('error','invalid_media'); end if;

  if exists (
    select 1 from unnest(p.platforms) as t(platform)
    where not exists (select 1 from public.social_publication_jobs j
      where j.post_id = p.id and j.post_version = p.publication_version and j.platform = t.platform and j.status in ('published','needs_review'))
      and not exists (select 1 from public.social_credentials c
        where c.organization_id = p.organization_id and c.platform = t.platform
          and coalesce(c.access_token_encrypted, c.access_token) is not null)
  ) then return jsonb_build_object('error','platform_disconnected'); end if;

  insert into public.social_publication_jobs
    (post_id, organization_id, post_version, platform, credential_id, account_version, media_path,
      media_object_id, media_version, caption, description, available_at)
    select p.id, p.organization_id, p.publication_version, c.platform, c.id, c.publication_account_version,
      p.media_url, media.id, private.social_media_version(media), p.captions->c.platform, p.user_description, now()
    from public.social_credentials c where c.organization_id = p.organization_id and c.platform = any(p.platforms)
      and coalesce(c.access_token_encrypted, c.access_token) is not null
  on conflict (post_id,post_version,platform) do update
    set status = 'queued', available_at = now(), completed_at = null, last_error = null,
      attempts = 0, claim_token = null, lease_until = null
  where social_publication_jobs.status = 'failed'
    and social_publication_jobs.credential_id = excluded.credential_id
    and social_publication_jobs.account_version = excluded.account_version
    and social_publication_jobs.media_object_id = excluded.media_object_id
    and social_publication_jobs.media_version = excluded.media_version;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('error','delivery_requires_review'); end if;

  update public.social_posts set status = 'publishing', native_publication_owner = true, publish_error = null, approval_status = 'approved',
    approved_at = coalesce(approved_at, now()), approved_by = coalesce(approved_by, p_actor), updated_at = now()
  where id = p.id and organization_id = p.organization_id;
  return jsonb_build_object('status','publishing','queued',n);
end;
$$;

create function public.enqueue_due_social_publications(p_limit integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare p record; result jsonb; queued integer := 0;
begin
  for p in select id, organization_id from public.social_posts
    where status = 'scheduled' and scheduled_at <= now() and organization_id is not null
      and (approval_status = 'approved' or approved_at is not null) and approval_status is distinct from 'rejected'
    order by scheduled_at,id limit least(greatest(coalesce(p_limit, 1), 1), 10) for update skip locked
  loop
    result := public.enqueue_social_publication(p.id,p.organization_id,null);
    if result ? 'error' then
      update public.social_posts set status = 'draft', approved_at = null, approval_status = 'draft', publish_error = case result->>'error'
        when 'platform_disconnected' then 'Reconnect every selected platform before scheduling again.'
        when 'invalid_media' then 'Select media stored in this organization before scheduling again.'
        else 'Update this post before scheduling again.' end, updated_at = now()
      where id = p.id and organization_id = p.organization_id;
    else queued := queued + 1; end if;
  end loop;
  return queued;
end;
$$;

create function private.update_social_publication_summary(p_post uuid,p_org uuid,p_version uuid)
returns void language sql security invoker set search_path = '' as $$
  with outcomes as (
    select bool_or(status in ('queued','claimed','publishing')) as active,
      bool_and(status = 'published') as success,
      string_agg(platform, ', ' order by platform) filter (where status = 'needs_review') as unknown,
      string_agg(platform, ', ' order by platform) filter (where status = 'failed') as failed
    from public.social_publication_jobs where post_id = p_post and organization_id = p_org and post_version = p_version
  )
  update public.social_posts p set status = case when o.active then 'publishing' when o.success then 'published' else 'failed' end,
    published_at = case when o.success then now() end,
    publish_error = nullif(concat_ws(' ', 'Delivery needs review on ' || o.unknown || '.', 'Publishing failed on ' || o.failed || '.'), ''),
    updated_at = now()
  from outcomes o where p.id = p_post and p.organization_id = p_org and p.publication_version = p_version
$$;

create function public.claim_social_publication(p_platforms text[]) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare j public.social_publication_jobs; p record;
begin
  -- Serialize outcome updates on the post, then touch the corresponding job rows.
  for p in
    select s.id, s.organization_id, s.publication_version from public.social_posts s
    where exists (select 1 from public.social_publication_jobs o where o.post_id = s.id
      and o.post_version = s.publication_version and o.lease_until <= now() and
        (o.status = 'publishing' or (o.status = 'claimed' and o.attempts >= 5)))
    order by s.id limit 10 for update skip locked
  loop
    update public.social_publication_jobs set status = case when status = 'publishing' then 'needs_review' else 'failed' end,
      last_error = case when status = 'publishing' then 'delivery_unknown' else 'attempts_exhausted' end,
      lease_until = null, claim_token = null
    where post_id = p.id and post_version = p.publication_version and lease_until <= now()
      and (status = 'publishing' or (status = 'claimed' and attempts >= 5));
    perform private.update_social_publication_summary(p.id,p.organization_id,p.publication_version);
  end loop;

  update public.social_publication_jobs set status = 'claimed', attempts = attempts + 1,
    claim_token = gen_random_uuid(), lease_until = now() + interval '2 minutes'
  where id = (
    select o.id from public.social_publication_jobs o join public.social_posts s
      on s.id = o.post_id and s.organization_id = o.organization_id and s.publication_version = o.post_version
    where o.platform = any(p_platforms) and s.status = 'publishing'
      and o.attempts < 5 and o.available_at <= now() and (o.status = 'queued' or (o.status = 'claimed' and o.lease_until <= now()))
    order by o.available_at,o.id limit 1 for update of o skip locked
  ) returning * into j;
  if not found then return null; end if;
  return to_jsonb(j);
end;
$$;

create function public.begin_social_publication(p_job uuid,p_token uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  update public.social_publication_jobs j set status = 'publishing'
  from public.social_posts p, public.social_credentials c, storage.objects o
  where j.id = p_job and j.claim_token = p_token and j.status = 'claimed' and j.lease_until > clock_timestamp()
    and p.id = j.post_id and p.organization_id = j.organization_id and p.publication_version = j.post_version
    and p.status = 'publishing' and p.approval_status = 'approved' and p.approved_at is not null
    and c.id = j.credential_id and c.organization_id = j.organization_id and c.platform = j.platform
    and c.publication_account_version = j.account_version and coalesce(c.access_token_encrypted,c.access_token) is not null
    and o.bucket_id = 'post-media' and o.name = j.media_path and o.id = j.media_object_id
    and private.social_media_version(o) = j.media_version;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create function public.finish_social_publication(p_job uuid,p_token uuid,p_outcome text,p_provider_id text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare j public.social_publication_jobs;
begin
  perform 1 from public.social_posts p join public.social_publication_jobs o
    on o.post_id = p.id and o.organization_id = p.organization_id and o.post_version = p.publication_version
  where o.id = p_job for update of p;
  if not found then return false; end if;
  select * into j from public.social_publication_jobs where id = p_job and claim_token = p_token
    and lease_until > clock_timestamp() for update;
  if not found or not (
    (j.status = 'claimed' and p_outcome in ('inputs_changed','retry'))
    or (j.status = 'publishing' and p_outcome in ('published','rejected','unknown'))
  ) then return false; end if;
  if p_outcome = 'published' and nullif(trim(p_provider_id), '') is null then return false; end if;

  update public.social_publication_jobs set
    status = case when p_outcome = 'published' then 'published' when p_outcome = 'unknown' then 'needs_review'
      when p_outcome = 'retry' and attempts < 5 then 'queued' else 'failed' end,
    provider_post_id = case when p_outcome = 'published' then left(p_provider_id,512) end,
    last_error = case when p_outcome <> 'published' then p_outcome end,
    available_at = now() + interval '2 minutes' * attempts,
    completed_at = case when p_outcome in ('published','rejected','unknown','inputs_changed') or attempts >= 5 then now() end,
    claim_token = null, lease_until = null
  where id = j.id;
  perform private.update_social_publication_summary(j.post_id,j.organization_id,j.post_version);
  return true;
end;
$$;

revoke all on function private.guard_publication_version(), private.rotate_publication_account_version(),
  private.social_media_version(storage.objects), public.enqueue_social_publication(uuid,uuid,uuid),
  public.enqueue_due_social_publications(integer),
  private.update_social_publication_summary(uuid,uuid,uuid), public.claim_social_publication(text[]),
  public.begin_social_publication(uuid,uuid), public.finish_social_publication(uuid,uuid,text,text)
from public, anon, authenticated;
grant execute on function private.social_media_version(storage.objects), public.enqueue_social_publication(uuid,uuid,uuid),
  public.enqueue_due_social_publications(integer),
  private.update_social_publication_summary(uuid,uuid,uuid), public.claim_social_publication(text[]),
  public.begin_social_publication(uuid,uuid), public.finish_social_publication(uuid,uuid,text,text) to service_role;
