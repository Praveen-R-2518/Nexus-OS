grant select, update on public.background_jobs to service_role;

create or replace function public.claim_background_jobs_by_kind(
  p_limit integer,
  p_locked_by text,
  p_lock_ttl_seconds integer,
  p_kind text
)
returns setof public.background_jobs
language sql
security invoker
set search_path = ''
as $$
  with claimable as (
    select j.id
    from public.background_jobs j
    where j.kind = p_kind
      and (
        (j.status = 'queued' and j.run_after <= now())
        or (j.status = 'running' and j.locked_at < now() - make_interval(
          secs => greatest(p_lock_ttl_seconds, 360)
        ))
      )
    order by j.created_at, j.id
    limit least(greatest(p_limit, 1), 20)
    for update skip locked
  )
  update public.background_jobs j
  set status = 'running', locked_at = now(), locked_by = p_locked_by,
      attempts = j.attempts + 1, error = null
  from claimable c
  where j.id = c.id
  returning j.*;
$$;

revoke all on function public.claim_background_jobs_by_kind(integer, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.claim_background_jobs_by_kind(integer, text, integer, text)
  to service_role;
