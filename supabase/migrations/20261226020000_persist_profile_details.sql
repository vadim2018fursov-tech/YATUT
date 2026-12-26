-- Persist the public profile details currently edited in the profile modal.
alter table public.profiles
  add column if not exists work text not null default '',
  add column if not exists education text not null default '',
  add column if not exists interests text[] not null default '{}';

-- The base profile update privilege is restricted to an explicit allow-list.
grant update (
  work,
  education,
  interests
) on table public.profiles
  to authenticated;
