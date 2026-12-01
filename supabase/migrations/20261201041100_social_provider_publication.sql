alter table public.social_credentials
  add column publishing_account_id text,
  add column publishing_page_id text;

create or replace function private.rotate_publication_account_version() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare token_changed boolean;
begin
  if tg_op = 'INSERT' then
    if current_user in ('anon','authenticated') then
      new.publishing_account_id := null;
      new.publishing_page_id := null;
    end if;
    new.publication_account_version := gen_random_uuid();
    return new;
  end if;

  new.publication_account_version := old.publication_account_version;
  token_changed := (new.organization_id,new.platform,new.access_token,new.access_token_encrypted,
      new.refresh_token,new.refresh_token_encrypted,new.token_expires_at)
    is distinct from (old.organization_id,old.platform,old.access_token,old.access_token_encrypted,
      old.refresh_token,old.refresh_token_encrypted,old.token_expires_at);
  if current_user in ('anon','authenticated') then
    new.publishing_account_id := case when not token_changed then old.publishing_account_id end;
    new.publishing_page_id := case when not token_changed then old.publishing_page_id end;
  end if;
  if token_changed or (new.publishing_account_id,new.publishing_page_id)
    is distinct from (old.publishing_account_id,old.publishing_page_id) then
    new.publication_account_version := gen_random_uuid();
  end if;
  return new;
end;
$$;

drop trigger rotate_publication_account_version on public.social_credentials;
create trigger rotate_publication_account_version before insert or update on public.social_credentials
for each row execute function private.rotate_publication_account_version();

alter table public.social_publication_jobs
  alter column media_path drop not null,
  alter column media_object_id drop not null,
  alter column media_version drop not null,
  add column instagram_container_id text,
  add column instagram_container_at timestamptz,
  add constraint social_publication_media_snapshot check (
    (media_path is null and media_object_id is null and media_version is null)
    or (media_path is not null and media_object_id is not null and media_version is not null)
  );

create function private.social_publication_inputs_match(j public.social_publication_jobs)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.social_posts p join public.social_credentials c
      on c.id = j.credential_id and c.organization_id = j.organization_id and c.platform = j.platform
    where p.id = j.post_id and p.organization_id = j.organization_id and p.publication_version = j.post_version
      and p.status = 'publishing' and p.approval_status = 'approved' and p.approved_at is not null
      and c.publication_account_version = j.account_version and coalesce(c.access_token_encrypted,c.access_token) is not null
      and (j.media_path is null or exists (
        select 1 from storage.objects o where o.bucket_id = 'post-media'
          and o.name = j.media_path and o.id = j.media_object_id and private.social_media_version(o) = j.media_version
      ))
  )
$$;

create function public.check_social_publication(p_job uuid,p_token uuid)
returns boolean language sql security invoker set search_path = '' as $$
  select exists (
    select 1 from public.social_publication_jobs j where j.id = p_job and j.claim_token = p_token
      and j.status = 'claimed' and j.lease_until > clock_timestamp() and private.social_publication_inputs_match(j)
  )
$$;

create function public.checkpoint_social_instagram_container(p_job uuid,p_token uuid,p_container text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if p_container is null or p_container !~ '^[0-9]{1,40}$' then return false; end if;
  update public.social_publication_jobs j set instagram_container_id = p_container, instagram_container_at = clock_timestamp()
  where j.id = p_job and j.claim_token = p_token and j.platform = 'instagram' and j.status = 'claimed'
    and j.lease_until > clock_timestamp() and j.instagram_container_id is null and private.social_publication_inputs_match(j);
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create or replace function public.begin_social_publication(p_job uuid,p_token uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare changed integer; media uuid;
begin
  select media_object_id into media from public.social_publication_jobs
  where id=p_job and claim_token=p_token and status='claimed';
  if not found then return false; end if;
  if media is not null then
    perform 1 from storage.objects where id=media for share;
    if not found then return false; end if;
  end if;
  update public.social_publication_jobs j set status = 'publishing'
  where j.id = p_job and j.claim_token = p_token and j.status = 'claimed' and j.lease_until > clock_timestamp()
    and (j.platform <> 'instagram' or j.instagram_container_id is not null)
    and private.social_publication_inputs_match(j);
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function private.social_publication_inputs_match(public.social_publication_jobs),
  public.check_social_publication(uuid,uuid), public.checkpoint_social_instagram_container(uuid,uuid,text)
from public,anon,authenticated;
grant execute on function private.social_publication_inputs_match(public.social_publication_jobs),
  public.check_social_publication(uuid,uuid), public.checkpoint_social_instagram_container(uuid,uuid,text) to service_role;

create or replace function public.enqueue_social_publication(p_post uuid, p_org uuid, p_actor uuid)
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
  if nullif(trim(p.media_url), '') is null then
    if 'instagram' = any(p.platforms) then return jsonb_build_object('error','invalid_media'); end if;
    if nullif(trim(p.user_description), '') is null and not exists (
      select 1 from jsonb_each(case when jsonb_typeof(p.captions) = 'object' then p.captions else '{}'::jsonb end) caption
      where caption.key = any(p.platforms) and nullif(trim(caption.value->>'caption'),'') is not null
    ) then return jsonb_build_object('error','invalid_media'); end if;
  else
    if p.media_url !~ ('^' || p.organization_id::text || '/[A-Za-z0-9_./-]+$')
      or p.media_url ~ '(^|/)\.{1,2}(/|$)' then return jsonb_build_object('error','invalid_media'); end if;
    select * into media from storage.objects where bucket_id = 'post-media' and name = p.media_url;
    if not found then return jsonb_build_object('error','invalid_media'); end if;
  end if;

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
      media.name, media.id, case when media.id is not null then private.social_media_version(media) end,
      p.captions->c.platform, p.user_description, now()
    from public.social_credentials c where c.organization_id = p.organization_id and c.platform = any(p.platforms)
      and coalesce(c.access_token_encrypted, c.access_token) is not null
  on conflict (post_id,post_version,platform) do update
    set status = 'queued', available_at = now(), completed_at = null, last_error = null,
      attempts = 0, claim_token = null, lease_until = null,
      instagram_container_id = null, instagram_container_at = null
  where social_publication_jobs.status = 'failed'
    and social_publication_jobs.credential_id = excluded.credential_id
    and social_publication_jobs.account_version = excluded.account_version
    and social_publication_jobs.media_object_id is not distinct from excluded.media_object_id
    and social_publication_jobs.media_version is not distinct from excluded.media_version;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('error','delivery_requires_review'); end if;

  update public.social_posts set status = 'publishing', native_publication_owner = true, publish_error = null, approval_status = 'approved',
    approved_at = coalesce(approved_at, now()), approved_by = coalesce(approved_by, p_actor), updated_at = now()
  where id = p.id and organization_id = p.organization_id;
  return jsonb_build_object('status','publishing','queued',n);
end;
$$;


create or replace function public.finish_social_publication(p_job uuid,p_token uuid,p_outcome text,p_provider_id text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare j public.social_publication_jobs;
begin
  perform 1 from public.social_posts p join public.social_publication_jobs o
    on o.post_id = p.id and o.organization_id = p.organization_id and o.post_version = p.publication_version
  where o.id = p_job for update of p;
  if not found then return false; end if;
  select * into j from public.social_publication_jobs where id = p_job and claim_token = p_token
    and lease_until > clock_timestamp() for update;
  if not found or p_outcome is null or not (
    (j.status = 'claimed' and p_outcome in ('inputs_changed','retry','rejected','unknown')
      or (j.status = 'claimed' and p_outcome = 'waiting' and j.instagram_container_id is not null))
    or (j.status = 'publishing' and p_outcome in ('published','rejected','unknown','throttled'))
  ) then return false; end if;
  if p_outcome = 'published' and nullif(trim(p_provider_id), '') is null then return false; end if;

  update public.social_publication_jobs set
    status = case when p_outcome = 'published' then 'published' when p_outcome = 'unknown' then 'needs_review'
      when p_outcome = 'waiting' or (p_outcome in ('retry','throttled') and attempts < 5) then 'queued' else 'failed' end,
    provider_post_id = case when p_outcome = 'published' then left(p_provider_id,512) end,
    last_error = case when p_outcome not in ('published','waiting') then p_outcome end,
    attempts = case when p_outcome = 'waiting' then greatest(attempts - 1, 0) else attempts end,
    available_at = now() + case when p_outcome = 'waiting' then interval '1 minute'
      when p_outcome = 'throttled' then interval '10 minutes' * attempts else interval '2 minutes' * attempts end,
    completed_at = case when p_outcome in ('published','rejected','unknown','inputs_changed')
      or (p_outcome <> 'waiting' and attempts >= 5) then now() end,
    claim_token = null, lease_until = null
  where id = j.id;
  perform private.update_social_publication_summary(j.post_id,j.organization_id,j.post_version);
  return true;
end;
$$;


create index social_publication_media_lock_idx on public.social_publication_jobs (media_object_id)
  where media_object_id is not null and status in ('queued','claimed','publishing','needs_review','published');

create function private.social_media_in_use(p_object uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_publication_jobs j where j.media_object_id = p_object
    and (j.status in ('queued','claimed','publishing','needs_review')
      or (j.status = 'published' and j.platform in ('x','linkedin') and j.completed_at > now()-interval '24 hours')))
$$;
revoke all on function private.social_media_in_use(uuid) from public,anon,authenticated;
grant execute on function private.social_media_in_use(uuid) to authenticated;

-- Signed links and slower providers can read the approved file after the HTTP dispatch starts.
create policy "protect publishing media from replacement" on storage.objects as restrictive
  for update to authenticated
  using (bucket_id <> 'post-media' or not private.social_media_in_use(id))
  with check (bucket_id <> 'post-media' or not private.social_media_in_use(id));

create policy "protect publishing media from deletion" on storage.objects as restrictive
  for delete to authenticated using (bucket_id <> 'post-media' or not private.social_media_in_use(id));
