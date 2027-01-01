-- Minimal YATUT-DEV bootstrap for PULSE LIVE only.
-- No user rows are copied or inserted by this migration.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null default '',
  avatar_url text,
  verified boolean not null default false
);

create table public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  constraint friendships_no_self_check check (user_id <> friend_id)
);
create index friendships_friend_user_idx
  on public.friendships (friend_id, user_id);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_no_self_check check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx
  on public.blocks (blocked_id, created_at desc);

create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_no_self_check check (follower_id <> following_id)
);
create index follows_following_idx
  on public.follows (following_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.follows enable row level security;

revoke all on public.profiles, public.friendships, public.blocks, public.follows
  from anon, authenticated;
grant select on public.profiles, public.friendships, public.blocks, public.follows
  to authenticated;

create policy profiles_authenticated_read
  on public.profiles for select to authenticated
  using (true);

create policy friendships_participants_read
  on public.friendships for select to authenticated
  using ((select auth.uid()) = user_id or (select auth.uid()) = friend_id);

create policy blocks_participants_read
  on public.blocks for select to authenticated
  using ((select auth.uid()) = blocker_id or (select auth.uid()) = blocked_id);

create or replace function private.users_blocked(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_user_a is null or p_user_b is null then true
    else exists (
      select 1
      from public.blocks b
      where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
         or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
    )
  end;
$$;
revoke all on function private.users_blocked(uuid, uuid) from public, anon;
grant execute on function private.users_blocked(uuid, uuid) to authenticated;

create policy follows_readable_without_blocks
  on public.follows for select to authenticated
  using (
    not private.users_blocked((select auth.uid()), follower_id)
    and not private.users_blocked((select auth.uid()), following_id)
  );

-- Provision only profiles for users created in this DEV project after bootstrap.
create or replace function private.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base text;
  v_username text;
begin
  v_base := lower(regexp_replace(
    coalesce(
      new.raw_user_meta_data ->> 'username',
      split_part(coalesce(new.email, ''), '@', 1),
      'user'
    ),
    '[^a-zA-Z0-9_.]+', '', 'g'
  ));
  if v_base = '' then
    v_base := 'user';
  end if;
  v_username := left(v_base, 48);

  begin
    insert into public.profiles (id, username, full_name)
    values (
      new.id,
      v_username,
      coalesce(new.raw_user_meta_data ->> 'full_name', '')
    )
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, username, full_name)
    values (
      new.id,
      left(v_base, 39) || '_' || substr(new.id::text, 1, 8),
      coalesce(new.raw_user_meta_data ->> 'full_name', '')
    )
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;
revoke all on function private.handle_new_user_profile() from public, anon, authenticated;

create trigger on_auth_user_created_minimal_profile
  after insert on auth.users
  for each row execute function private.handle_new_user_profile();
