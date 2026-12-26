-- PULSE LIVE domain model. Review and apply only through a controlled migration.
-- Audio/video is transported by the SFU; Supabase stores control-plane metadata and chat.

create table if not exists public.pulse_live_streams (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  visibility text not null default 'public'
    check (visibility in ('public', 'followers', 'friends', 'private')),
  status text not null default 'created'
    check (status in ('created', 'live', 'ended', 'failed')),
  provider text not null default 'livekit' check (provider = 'livekit'),
  provider_room_name text not null unique,
  thumbnail_path text,
  started_at timestamptz,
  ended_at timestamptz,
  last_activity_at timestamptz,
  host_disconnected_at timestamptz,
  recording_status text not null default 'not_requested'
    check (recording_status in ('not_requested', 'queued', 'recording', 'ready', 'failed')),
  recording_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pulse_live_stream_lifecycle_check check (
    (status = 'created' and started_at is null and ended_at is null)
    or (status = 'live' and started_at is not null and ended_at is null)
    or (status in ('ended', 'failed') and ended_at is not null)
  )
);

-- Keep stream metadata timestamps consistent for every server-side state change.
create or replace function public.set_pulse_live_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists pulse_live_streams_set_updated_at on public.pulse_live_streams;
create trigger pulse_live_streams_set_updated_at
  before update on public.pulse_live_streams
  for each row execute function public.set_pulse_live_updated_at();

create index if not exists pulse_live_streams_status_created_idx
  on public.pulse_live_streams (status, created_at desc);

-- A host can have at most one created/live session, including concurrent create requests.
create unique index if not exists pulse_live_one_active_per_host_idx
  on public.pulse_live_streams (host_user_id)
  where status in ('created', 'live');
create index if not exists pulse_live_streams_host_created_idx
  on public.pulse_live_streams (host_user_id, created_at desc);

create table if not exists public.pulse_live_chat_messages (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.pulse_live_streams(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  moderation_state text not null default 'visible'
    check (moderation_state in ('visible', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);

create index if not exists pulse_live_chat_stream_created_idx
  on public.pulse_live_chat_messages (stream_id, created_at desc);
create index if not exists pulse_live_chat_author_created_idx
  on public.pulse_live_chat_messages (author_id, created_at desc);

alter table public.pulse_live_streams enable row level security;
alter table public.pulse_live_chat_messages enable row level security;
revoke all on public.pulse_live_streams, public.pulse_live_chat_messages from anon, authenticated;
grant select on public.pulse_live_streams, public.pulse_live_chat_messages to authenticated;

-- Relationship-aware visibility. This function is intentionally read-only.
create or replace function public.can_view_pulse_live_stream(p_stream_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_host_id uuid;
  v_visibility text;
begin
  if v_user_id is null then return false; end if;

  select host_user_id, visibility into v_host_id, v_visibility
  from public.pulse_live_streams
  where id = p_stream_id and status = 'live';

  if v_host_id is null then return false; end if;
  if v_user_id = v_host_id then return true; end if;

  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = v_user_id and b.blocked_id = v_host_id)
       or (b.blocker_id = v_host_id and b.blocked_id = v_user_id)
  ) then return false; end if;

  if v_visibility = 'public' then return true;
  elsif v_visibility = 'followers' then
    return exists (
      select 1 from public.follows f
      where f.follower_id = v_user_id and f.following_id = v_host_id
    );
  elsif v_visibility = 'friends' then
    return exists (
      select 1 from public.friendships f
      where (f.user_id = v_user_id and f.friend_id = v_host_id)
         or (f.user_id = v_host_id and f.friend_id = v_user_id)
    );
  end if;

  return false;
end;
$$;

revoke all on function public.can_view_pulse_live_stream(uuid) from public, anon;
grant execute on function public.can_view_pulse_live_stream(uuid) to authenticated;

drop policy if exists pulse_live_streams_select_visible on public.pulse_live_streams;
create policy pulse_live_streams_select_visible
  on public.pulse_live_streams for select to authenticated
  using (host_user_id = auth.uid() or public.can_view_pulse_live_stream(id));

drop policy if exists pulse_live_chat_select_visible on public.pulse_live_chat_messages;
create policy pulse_live_chat_select_visible
  on public.pulse_live_chat_messages for select to authenticated
  using (
    moderation_state = 'visible'
    and public.can_view_pulse_live_stream(stream_id)
  );

-- Chat writes go through a rate-limited RPC; no direct table writes.
create or replace function public.send_pulse_live_chat_message(p_stream_id uuid, p_body text)
returns public.pulse_live_chat_messages
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_message public.pulse_live_chat_messages;
  v_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 1000 then
    raise exception 'Message must contain 1 to 1000 characters' using errcode = '22023';
  end if;
  if not public.can_view_pulse_live_stream(p_stream_id) then
    raise exception 'Stream is unavailable' using errcode = '42501';
  end if;

  -- Lock the stream row while validating and inserting the message. This
  -- serializes chat sends against concurrent host/reconciler status changes,
  -- preventing a message from being inserted after the stream has ended.
  select status into v_status
  from public.pulse_live_streams
  where id = p_stream_id
  for update;
  if v_status is distinct from 'live' then
    raise exception 'Stream is not live' using errcode = '55000';
  end if;

  -- Re-evaluate visibility after acquiring the stream lock. The initial check
  -- avoids unnecessary locks for unauthorized callers; this second check
  -- closes the race with a concurrent visibility change or block/unfollow.
  if not public.can_view_pulse_live_stream(p_stream_id) then
    raise exception 'Stream is unavailable' using errcode = '42501';
  end if;

  -- Serialize sends per user to reduce concurrent rate-limit bypass.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  if (
    select count(*) from public.pulse_live_chat_messages
    where author_id = v_user_id and created_at > now() - interval '10 seconds'
  ) >= 5 then
    raise exception 'Chat rate limit exceeded' using errcode = '54000';
  end if;

  insert into public.pulse_live_chat_messages (stream_id, author_id, body)
  values (p_stream_id, v_user_id, v_body)
  returning * into v_message;
  return v_message;
end;
$$;

revoke all on function public.send_pulse_live_chat_message(uuid, text) from public, anon;
grant execute on function public.send_pulse_live_chat_message(uuid, text) to authenticated;

-- Enable Postgres Changes when the Supabase publication exists.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'pulse_live_streams'
    ) then
      alter publication supabase_realtime add table public.pulse_live_streams;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'pulse_live_chat_messages'
    ) then
      alter publication supabase_realtime add table public.pulse_live_chat_messages;
    end if;
  end if;
end;
$$;
