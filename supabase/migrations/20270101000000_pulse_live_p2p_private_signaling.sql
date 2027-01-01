-- DEV-only PULSE LIVE P2P signaling authorization.
-- This migration is intentionally committed for review only; do not apply to Production.
-- The client must claim a server-validated host/viewer lease before joining the private channel.

create table private.pulse_live_p2p_participants (
  stream_id uuid not null references public.pulse_live_streams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('host', 'viewer')),
  lease_expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (stream_id, user_id)
);

create unique index pulse_live_p2p_one_host_per_stream
  on private.pulse_live_p2p_participants (stream_id)
  where role = 'host';

create unique index pulse_live_p2p_one_viewer_per_stream
  on private.pulse_live_p2p_participants (stream_id)
  where role = 'viewer';

alter table private.pulse_live_p2p_participants enable row level security;

revoke all on table private.pulse_live_p2p_participants from anon, authenticated;
grant all on table private.pulse_live_p2p_participants to service_role;

create or replace function public.claim_pulse_live_p2p_participant(p_stream_id uuid)
returns table (
  accepted boolean,
  participant_role text,
  lease_expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_host_id uuid;
  v_role text;
  v_expires_at timestamptz := now() + interval '90 seconds';
begin
  if v_user_id is null or p_stream_id is null then
    return query select false, null::text, null::timestamptz;
    return;
  end if;

  select s.host_user_id
    into v_host_id
  from public.pulse_live_streams s
  where s.id = p_stream_id
    and s.status = 'live'
  for update;

  if v_host_id is null then
    return query select false, null::text, null::timestamptz;
    return;
  end if;

  if v_user_id = v_host_id then
    v_role := 'host';
  elsif private.can_view_pulse_live_stream(p_stream_id) then
    v_role := 'viewer';
  else
    return query select false, null::text, null::timestamptz;
    return;
  end if;

  delete from private.pulse_live_p2p_participants p
  where p.stream_id = p_stream_id
    and p.lease_expires_at <= now();

  begin
    insert into private.pulse_live_p2p_participants (
      stream_id,
      user_id,
      role,
      lease_expires_at,
      updated_at
    )
    values (
      p_stream_id,
      v_user_id,
      v_role,
      v_expires_at,
      now()
    )
    on conflict (stream_id, user_id)
    do update set
      role = excluded.role,
      lease_expires_at = excluded.lease_expires_at,
      updated_at = now();

  exception
    when unique_violation then
      return query select false, null::text, null::timestamptz;
      return;
  end;

  return query select true, v_role, v_expires_at;
end;
$function$;

create or replace function public.release_pulse_live_p2p_participant(p_stream_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or p_stream_id is null then
    return false;
  end if;

  delete from private.pulse_live_p2p_participants p
  where p.stream_id = p_stream_id
    and p.user_id = v_user_id;

  return found;
end;
$function$;

create or replace function private.can_access_pulse_live_p2p_channel()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_topic text := realtime.topic();
  v_stream_id uuid;
begin
  if v_user_id is null
    or v_topic !~ '^pulse-live-p2p:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    return false;
  end if;

  v_stream_id := substring(v_topic from 16)::uuid;

  return exists (
    select 1
    from private.pulse_live_p2p_participants p
    where p.stream_id = v_stream_id
      and p.user_id = v_user_id
      and p.role in ('host', 'viewer')
      and p.lease_expires_at > now()
  )
  and private.can_view_pulse_live_stream(v_stream_id);
end;
$function$;

revoke all on function public.claim_pulse_live_p2p_participant(uuid) from public, anon;
revoke all on function public.release_pulse_live_p2p_participant(uuid) from public, anon;
grant execute on function public.claim_pulse_live_p2p_participant(uuid) to authenticated;
grant execute on function public.release_pulse_live_p2p_participant(uuid) to authenticated;

revoke all on function private.can_access_pulse_live_p2p_channel() from public, anon;
grant execute on function private.can_access_pulse_live_p2p_channel() to authenticated;

drop policy if exists "pulse_live_p2p_participants_receive" on realtime.messages;
create policy "pulse_live_p2p_participants_receive"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and private.can_access_pulse_live_p2p_channel()
);

drop policy if exists "pulse_live_p2p_participants_send" on realtime.messages;
create policy "pulse_live_p2p_participants_send"
on realtime.messages
for insert
to authenticated
with check (
  extension = 'broadcast'
  and private.can_access_pulse_live_p2p_channel()
);
