-- System badges and admin privileges must never be writable by the profile owner.
-- Keep ordinary profile editing available through the existing owner RLS policy.
revoke update on table public.profiles
  from public, anon, authenticated;

revoke update (
  founder,
  verified,
  early_user,
  onboarding_completed_at
) on table public.profiles
  from public, anon, authenticated;

grant update (
  username,
  full_name,
  avatar_url,
  cover_url,
  bio,
  city,
  country,
  status,
  status_text,
  updated_at
) on table public.profiles
  to authenticated;

-- founder, verified, early_user and onboarding_completed_at remain server-managed.
