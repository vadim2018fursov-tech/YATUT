-- Early-user is a system-assigned badge, not a default granted to every signup.
alter table public.profiles
  alter column early_user set default false;

-- The original badge migration explicitly marked only the first profile as an early user.
-- Reconcile rows created while the old TRUE default was active with that original rule.
with first_profile as (
  select id
  from public.profiles
  order by created_at asc nulls last, id asc
  limit 1
)
update public.profiles p
set early_user = (p.id = first_profile.id)
from first_profile
where p.early_user is distinct from (p.id = first_profile.id);
