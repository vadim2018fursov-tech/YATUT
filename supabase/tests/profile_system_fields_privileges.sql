-- Read-only regression checks for the profile column privilege migration.
-- Run only AFTER migrations 20261226010000 and 20261226020000 have been
-- applied to an isolated test database or an explicitly approved environment.
-- This script performs no INSERT/UPDATE/DELETE and changes no schema.

DO $$
DECLARE
  restricted_columns text[] := ARRAY[
    'id',
    'verified',
    'founder',
    'early_user',
    'onboarding_completed_at',
    'created_at'
  ];
  editable_columns text[] := ARRAY[
    'username',
    'full_name',
    'avatar_url',
    'cover_url',
    'bio',
    'city',
    'country',
    'status',
    'status_text',
    'updated_at',
    'work',
    'education',
    'interests'
  ];
  column_name text;
BEGIN
  IF has_table_privilege('authenticated', 'public.profiles', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated still has table-level UPDATE on public.profiles';
  END IF;

  IF has_table_privilege('anon', 'public.profiles', 'UPDATE') THEN
    RAISE EXCEPTION 'anon still has table-level UPDATE on public.profiles';
  END IF;

  FOREACH column_name IN ARRAY restricted_columns LOOP
    IF has_column_privilege('authenticated', 'public.profiles', column_name, 'UPDATE') THEN
      RAISE EXCEPTION 'authenticated can still UPDATE protected profiles column: %', column_name;
    END IF;
    IF has_column_privilege('anon', 'public.profiles', column_name, 'UPDATE') THEN
      RAISE EXCEPTION 'anon can still UPDATE protected profiles column: %', column_name;
    END IF;
  END LOOP;

  FOREACH column_name IN ARRAY editable_columns LOOP
    IF NOT has_column_privilege('authenticated', 'public.profiles', column_name, 'UPDATE') THEN
      RAISE EXCEPTION 'authenticated cannot UPDATE expected editable profiles column: %', column_name;
    END IF;
  END LOOP;
END
$$;

SELECT
  'profile_column_privileges_ok' AS result,
  current_timestamp AS checked_at;
