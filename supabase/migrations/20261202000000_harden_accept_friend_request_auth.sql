-- Defense in depth: fail closed if this SECURITY DEFINER RPC is ever
-- reached without an authenticated user context.
create or replace function public.accept_friend_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  caller_id uuid := auth.uid();
  request_row public.friend_requests;
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select *
    into request_row
  from public.friend_requests
  where id = request_id
  for update;

  if request_row.id is null then
    raise exception 'Friend request not found';
  end if;

  if request_row.receiver_id is distinct from caller_id then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if request_row.status <> 'pending' then
    raise exception 'Friend request is not pending';
  end if;

  update public.friend_requests
  set status = 'accepted',
      updated_at = now()
  where id = request_id;

  insert into public.friendships (
    user_id,
    friend_id
  )
  values
    (request_row.sender_id, request_row.receiver_id),
    (request_row.receiver_id, request_row.sender_id)
  on conflict do nothing;
end;
$function$;
