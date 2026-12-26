-- Secure profile badges, admin issuance history, and automatic follower milestones.
-- This migration is intentionally committed to the integration branch only.
-- It is NOT applied to the production Supabase database.

create table if not exists public.profile_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_key text not null check (badge_key in (
    'verified','official','author','expert','volunteer','business',
    'community','trusted','organizer','leader','top-week','top-month',
    'recognized','voice','legend'
  )),
  source text not null default 'admin' check (source in ('admin','milestone')),
  reason text not null default '',
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  constraint profile_badges_user_badge_unique unique (user_id, badge_key)
);

create index if not exists profile_badges_user_id_idx
  on public.profile_badges(user_id, granted_at desc);

create table if not exists public.profile_badge_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_key text not null,
  action text not null check (action in ('granted','revoked')),
  source text not null check (source in ('admin','milestone')),
  reason text not null default '',
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists profile_badge_history_user_created_idx
  on public.profile_badge_history(user_id, created_at desc);

alter table public.profile_badges enable row level security;
alter table public.profile_badge_history enable row level security;

drop policy if exists "Public can read active profile badges" on public.profile_badges;
create policy "Public can read active profile badges"
  on public.profile_badges
  for select
  to anon, authenticated
  using (true);

revoke all on table public.profile_badges from public, anon, authenticated;
grant select (user_id, badge_key, source, granted_at)
  on table public.profile_badges to anon, authenticated;
revoke all on table public.profile_badge_history from public, anon, authenticated;

-- Preserve existing verified profiles in the new auditable badge registry.
with inserted as (
  insert into public.profile_badges(user_id, badge_key, source, reason)
  select p.id, 'verified', 'admin', 'Перенесено з наявного підтвердженого статусу'
  from public.profiles p
  where coalesce(p.verified, false)
  on conflict (user_id, badge_key) do nothing
  returning user_id, badge_key, reason
)
insert into public.profile_badge_history(user_id, badge_key, action, source, reason)
select user_id, badge_key, 'granted', 'admin', reason
from inserted;

create or replace function public.get_profile_badge_admin_users(search_query text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  caller_id uuid := auth.uid();
  clean_query text := nullif(left(trim(coalesce(search_query,'')), 80), '');
  result jsonb;
begin
  if caller_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = caller_id and coalesce(p.founder,false)
  ) then
    raise exception 'Admin access denied';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'username', p.username,
      'name', coalesce(nullif(p.full_name,''), p.username, 'Користувач'),
      'avatarUrl', p.avatar_url,
      'city', p.city,
      'badges', coalesce((
        select jsonb_agg(jsonb_build_object(
          'badgeKey', b.badge_key,
          'source', b.source,
          'reason', b.reason,
          'grantedAt', b.granted_at
        ) order by b.granted_at desc)
        from public.profile_badges b
        where b.user_id = p.id
      ), '[]'::jsonb),
      'history', coalesce((
        select jsonb_agg(jsonb_build_object(
          'badgeKey', h.badge_key,
          'action', h.action,
          'source', h.source,
          'reason', h.reason,
          'createdAt', h.created_at
        ) order by h.created_at desc)
        from (
          select *
          from public.profile_badge_history h
          where h.user_id = p.id
          order by h.created_at desc
          limit 8
        ) h
      ), '[]'::jsonb)
    ) order by p.created_at desc
  ), '[]'::jsonb)
  into result
  from (
    select p.*
    from public.profiles p
    where clean_query is null
       or p.username ilike '%' || clean_query || '%'
       or p.full_name ilike '%' || clean_query || '%'
       or p.city ilike '%' || clean_query || '%'
    order by p.created_at desc
    limit 100
  ) p;

  return result;
end;
$function$;

create or replace function public.grant_profile_badge(
  target_user_id uuid,
  badge_key text,
  reason text default ''
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  caller_id uuid := auth.uid();
  clean_reason text := left(trim(coalesce(reason,'')), 300);
  inserted_id uuid;
begin
  if caller_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = caller_id and coalesce(p.founder,false)
  ) then
    raise exception 'Admin access denied';
  end if;

  if badge_key is null or badge_key not in (
    'verified','official','author','expert','volunteer','business',
    'community','trusted','organizer','leader','top-week','top-month'
  ) then
    raise exception 'Badge cannot be assigned manually';
  end if;

  if target_user_id is null or not exists (
    select 1 from public.profiles p where p.id = target_user_id
  ) then
    raise exception 'Target user not found';
  end if;

  if target_user_id = caller_id then
    raise exception 'Cannot award badges to yourself';
  end if;

  if badge_key = 'verified' then
    update public.profiles set verified = true where id = target_user_id;
  end if;

  insert into public.profile_badges(user_id, badge_key, source, reason, granted_by)
  values (target_user_id, badge_key, 'admin', clean_reason, caller_id)
  on conflict (user_id, badge_key) do nothing
  returning id into inserted_id;

  if inserted_id is not null then
    insert into public.profile_badge_history(user_id, badge_key, action, source, reason, actor_id)
    values (target_user_id, badge_key, 'granted', 'admin', clean_reason, caller_id);
    return true;
  end if;

  return false;
end;
$function$;

create or replace function public.revoke_profile_badge(
  target_user_id uuid,
  target_badge_key text,
  reason text default ''
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  caller_id uuid := auth.uid();
  clean_reason text := left(trim(coalesce(reason,'')), 300);
  removed_id uuid;
begin
  if caller_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = caller_id and coalesce(p.founder,false)
  ) then
    raise exception 'Admin access denied';
  end if;

  delete from public.profile_badges
  where user_id = target_user_id
    and badge_key = target_badge_key
    and source = 'admin'
  returning id into removed_id;

  if removed_id is not null then
    if target_badge_key = 'verified' then
      update public.profiles set verified = false where id = target_user_id;
    end if;

    insert into public.profile_badge_history(user_id, badge_key, action, source, reason, actor_id)
    values (target_user_id, target_badge_key, 'revoked', 'admin', clean_reason, caller_id);
    return true;
  end if;

  return false;
end;
$function$;

create or replace function public.sync_profile_follower_milestones()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  target_id uuid := new.following_id;
  follower_total bigint;
  milestone record;
  inserted_id uuid;
begin
  select count(*) into follower_total
  from public.follows f
  where f.following_id = target_id;

  for milestone in
    select * from (values
      ('recognized'::text, 10000::bigint),
      ('voice'::text, 100000::bigint),
      ('legend'::text, 1000000::bigint)
    ) as levels(badge_key, threshold)
  loop
    if follower_total >= milestone.threshold then
      insert into public.profile_badges(user_id, badge_key, source, reason)
      values (target_id, milestone.badge_key, 'milestone',
        'Автоматичне досягнення: ' || milestone.threshold::text || ' підписників')
      on conflict (user_id, badge_key) do nothing
      returning id into inserted_id;

      if inserted_id is not null then
        insert into public.profile_badge_history(user_id, badge_key, action, source, reason)
        values (target_id, milestone.badge_key, 'granted', 'milestone',
          'Досягнуто ' || milestone.threshold::text || ' підписників');
      end if;

      inserted_id := null;
    end if;
  end loop;

  return new;
end;
$function$;

drop trigger if exists sync_profile_follower_milestones on public.follows;
create trigger sync_profile_follower_milestones
  after insert on public.follows
  for each row execute function public.sync_profile_follower_milestones();

-- Backfill milestone badges for accounts that already meet a threshold.
with follower_totals as (
  select p.id as user_id, count(f.follower_id) as total
  from public.profiles p
  left join public.follows f on f.following_id = p.id
  group by p.id
),
milestones as (
  select user_id, 'recognized'::text as badge_key, 10000::bigint as threshold
  from follower_totals where total >= 10000
  union all
  select user_id, 'voice', 100000 from follower_totals where total >= 100000
  union all
  select user_id, 'legend', 1000000 from follower_totals where total >= 1000000
),
inserted as (
  insert into public.profile_badges(user_id, badge_key, source, reason)
  select user_id, badge_key, 'milestone',
    'Автоматичне досягнення: ' || threshold::text || ' підписників'
  from milestones
  on conflict (user_id, badge_key) do nothing
  returning user_id, badge_key, reason
)
insert into public.profile_badge_history(user_id, badge_key, action, source, reason)
select user_id, badge_key, 'granted', 'milestone', reason
from inserted;

revoke all on function public.get_profile_badge_admin_users(text) from public, anon;
revoke all on function public.grant_profile_badge(uuid,text,text) from public, anon;
revoke all on function public.revoke_profile_badge(uuid,text,text) from public, anon;
revoke all on function public.sync_profile_follower_milestones() from public, anon, authenticated;
grant execute on function public.get_profile_badge_admin_users(text) to authenticated;
grant execute on function public.grant_profile_badge(uuid,text,text) to authenticated;
grant execute on function public.revoke_profile_badge(uuid,text,text) to authenticated;
