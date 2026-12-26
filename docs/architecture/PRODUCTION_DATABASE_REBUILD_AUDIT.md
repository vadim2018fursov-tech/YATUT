# ЯТУТ — production database inventory and DEV rebuild gate

Audit date: 2026-12-26  
Production project: `YATUT` (`yqskwqahmkeiconsrhoy`)  
Development project: `YATUT-DEV` (`arsneidymkshhwbhfedg`)  
Repository branch: `integration/yatut-all-changes`

## Scope and safety

This was a read-only structural inspection of Production. No application rows were copied or exported. No schema, policy, function, secret, Edge Function, or project setting was changed. The separate `YATUT-DEV` project is active but has not yet been connected to the app.

Production and DEV are separate projects in the same Free organization. Do not point Preview at DEV until the schema and backend behavior have been reconstructed and validated. Do not apply any of these changes to Production as part of this task.

## Verified Production inventory

| Object | Count / state |
|---|---:|
| Public tables | 43 |
| Public columns | 342 |
| Public constraints | 471 |
| Public indexes | 131 |
| Public RLS policies | 105 |
| Public table triggers | 61 distinct triggers / 132 trigger-event rows |
| Public SQL functions | 64 |
| Private SQL functions | 53 |
| Storage buckets | 5 |
| Storage policies | 16 |
| Installed PostgreSQL extensions | 6 |
| Active Supabase Edge Functions | 2 |
| Tables in `supabase_realtime` publication | 28 |

All 43 Production public tables have RLS enabled. RLS is not forced at the table level, so the role grants, policy expressions, SECURITY DEFINER functions, and function ownership/search_path are part of the security model and must be reconstructed together.

Installed extensions observed: `pg_net`, `pg_stat_statements`, `pgcrypto`, `plpgsql`, `supabase_vault`, and `uuid-ossp`. `pg_cron` is not installed; querying `cron.job` returned relation-not-found. Do not assume a database cron schedule exists.

Active Edge Functions observed:
- `send-web-push` (JWT verification disabled; function performs its own shared-secret check)
- `admin-user-sanctions` (JWT verification enabled; validates caller and founder status)

Storage buckets observed:
- `avatars` (public)
- `post-media` (public)
- `chat-media` (private)
- `story-media` (private)
- `community-media` (public)

## Verified DEV state

The DEV project reports `ACTIVE_HEALTHY`. Its application schema is still empty: no app migrations are recorded and no public application tables are present. Supabase's built-in Storage tables exist, as expected. No Production application data has been copied.

## Migration-source mismatch

Production records 67 applied migrations. The integration branch currently contains 44 SQL migration files. A name-based comparison previously found 42 Production migration records without a matching SQL file in that branch. The repository's `supabase/schema.sql` is only a small base schema (7 tables), not a full schema dump.

Therefore:
- Do not run all 44 repository migrations blindly against DEV.
- Do not treat `supabase/schema.sql` as a complete bootstrap.
- Do not connect the app's Preview environment to this empty DEV database yet.
- Do not apply reconstructed DDL to Production.

## Required reconstruction sequence

1. Export catalog definitions in bounded batches: table columns/defaults, primary/unique/foreign/check constraints, indexes, custom types, sequences, views, grants, RLS enablement, and policies.
2. Export all public and private function definitions, including SECURITY DEFINER flags, owners, grants, and fixed `search_path`.
3. Export trigger definitions and their referenced functions, preserving event timing/order and dependencies.
4. Recreate Storage bucket metadata and Storage object policies without copying object rows or files.
5. Recreate the Realtime publication membership.
6. Retrieve and version the two deployed Edge Function sources and identify their required secrets. Do not copy secret values into Git.
7. Compare the reconstructed schema with repository migrations and document each divergence before applying anything.
8. Apply the reviewed, ordered schema to DEV only; then verify table/column/constraint/index/policy/function/trigger counts and run backend smoke tests.
9. Only after DEV passes, configure a Preview-only environment to use DEV. Production environment variables remain unchanged.

## Current gate

**Blocked — schema reconstruction is incomplete.** This inventory is not a restorable SQL dump. The counts above are verified catalog facts, not proof that the DEV project is ready. The next implementation step is to extract complete DDL in bounded, inspectable batches and reconcile it against the repository migration history.
