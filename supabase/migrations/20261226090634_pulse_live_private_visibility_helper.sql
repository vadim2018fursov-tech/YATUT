-- Keep the relationship-aware visibility helper outside the exposed Data API schema.
create or replace function private.can_view_pulse_live_stream(p_stream_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_host_id uuid;
  v_visibility text;
begin
  if v_user_id is null then
    return false;
  end if;

  select host_user_id, visibility
    into v_host_id, v_visibility
  from public.pulse_live_streams
  where id = p_stream_id
    and status = 'live';

  if v_host_id is null then
    return false;
  end if;
  if v_user_id = v_host_id then
    return true;
  end if;
  if private.users_blocked(v_user_id, v_host_id) then
    return false;
  end if;

  if v_visibility = 'public' then
    return true;
  elsif v_visibility = 'followers' then
    return exists (
      select 1
      from public.follows f
      where f.follower_id = v_user_id
        and f.following_id = v_host_id
    );
  elsif v_visibility = 'friends' then
    return exists (
      select 1
      from public.friendships f
      where (f.user_id = v_user_id and f.friend_id = v_host_id)
         or (f.user_id = v_host_id and f.friend_id = v_user_id)
    );
  end if;

  return false;
end;
$$;
revoke all on function private.can_view_pulse_live_stream(uuid) from public, anon;
grant execute on function private.can_view_pulse_live_stream(uuid) to authenticated;

drop policy if exists pulse_live_streams_select_visible on public.pulse_live_streams;
create policy pulse_live_streams_select_visible
  on public.pulse_live_streams for select to authenticated
  using (
    host_user_id = (select auth.uid())
    or private.can_view_pulse_live_stream(id)
  );

drop policy if exists pulse_live_chat_select_visible on public.pulse_live_chat_messages;
create policy pulse_live_chat_select_visible
  on public.pulse_live_chat_messages for select to authenticated
  using (
    moderation_state = 'visible'
    and private.can_view_pulse_live_stream(stream_id)
  );

-- The chat RPC remains public because the client invokes it through PostgREST.
-- It is intentionally SECURITY DEFINER, but only authenticated users can execute it.
create or replace function public.send_pulse_live_chat_message(p_stream_id uuid, p_body text)
returns public.pulse_live_chat_messages
language plpgsql
security definer
set search_path = ''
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
  if not private.can_view_pulse_live_stream(p_stream_id) then
    raise exception 'Stream is unavailable' using errcode = '42501';
  end if;

  select status into v_status
  from public.pulse_live_streams
  where id = p_stream_id
  for update;
  if v_status is distinct from 'live' then
    raise exception 'Stream is not live' using errcode = '55000';
  end if;

  if not private.can_view_pulse_live_stream(p_stream_id) then
    raise exception 'Stream is unavailable' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  if (
    select count(*)
    from public.pulse_live_chat_messages
    where author_id = v_user_id
      and created_at > now() - interval '10 seconds'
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

revoke all on function public.can_view_pulse_live_stream(uuid) from public, anon, authenticated;
drop function public.can_view_pulse_live_stream(uuid);
