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
| Public constraints | 205 |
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

## Reconstruction progress — catalog batch 1

A fresh read-only catalog pass confirmed the complete public-table inventory and column counts. Every row below has RLS enabled.

| Table | Columns | Table | Columns |
|---|---:|---|---:|
| blocks | 3 | comments | 7 |
| communities | 19 | community_join_requests | 6 |
| community_members | 5 | community_post_comments | 6 |
| community_post_reactions | 5 | community_posts | 7 |
| conversation_members | 5 | conversations | 9 |
| event_invites | 7 | event_likes | 3 |
| event_participants | 5 | events | 16 |
| feed_feedback | 6 | feed_post_signals | 9 |
| follows | 3 | friend_requests | 6 |
| friendships | 3 | messages | 14 |
| native_push_tokens | 10 | nearby_place_history | 9 |
| nearby_place_reviews | 7 | nearby_places | 15 |
| notifications | 11 | post_reactions | 4 |
| posts | 12 | profiles | 16 |
| pulse_comments | 7 | pulse_creator_daily_metrics | 7 |
| pulse_feedback | 6 | pulse_media | 22 |
| pulse_reactions | 4 | pulse_share_events | 4 |
| pulse_views | 3 | pulse_watch_signals | 10 |
| push_subscriptions | 9 | saved_items | 6 |
| stories | 11 | story_views | 3 |
| user_reports | 7 | user_sanctions | 12 |
| user_settings | 3 | | |

The verbose table catalog also exposed primary keys, foreign-key relationships, defaults, nullability, and selected check constraints. A first metadata batch separately enumerated per-table constraint, policy, and trigger counts. The exact public constraint totals are 43 primary keys, 87 foreign keys, 9 unique constraints, and 66 check constraints (205 total). An earlier aggregate value of 471 was incorrect for the public schema and has been corrected here. A schema-wide catalog query also includes system schemas, so those totals must not be presented as application constraints.

## Reconstruction progress — catalog batch 2

Read-only extraction confirmed all 105 public RLS policies and their role/command distribution:

| Role | SELECT | INSERT | UPDATE | DELETE | Total |
|---|---:|---:|---:|---:|---:|
| `authenticated` | 41 | 25 | 19 | 18 | 103 |
| `anon` | 2 | 0 | 0 | 0 | 2 |

The two anonymous policies are narrowly scoped to public PULSE media and comments. Most other policies require `authenticated` and depend on helper functions in the `private` schema, including checks for blocked users, post/story visibility, conversation membership, and community permissions. Those helper functions must be reconstructed before these policies can be meaningfully validated.

The 131 public indexes break down into 43 primary indexes, 17 additional unique indexes (60 unique indexes total, counting primary indexes), 12 partial indexes, and 2 expression indexes. Index definitions are present in the Production catalog and still need to be exported in stable, table-batched form. The 205 public constraints are 43 primary keys, 87 foreign keys, 9 unique constraints, and 66 checks.

These are catalog findings, not a restorable SQL dump. A subsequent catalog pass retrieved all 61 non-internal trigger definitions, their owning tables, referenced functions, event timing, and enabled state. All inspected application triggers are enabled. Most use `private`-schema trigger functions; notable integrations include notification dispatch, community/event conversation synchronization, and PULSE counter/analytics maintenance.

The 117 application SQL functions were classified by schema, language, and SECURITY DEFINER status: `private` contains 52 SECURITY DEFINER functions and 1 invoker function; `public` contains 55 SECURITY DEFINER functions and 9 invoker functions. All 107 SECURITY DEFINER functions in these two schemas have an explicit function-level `search_path` setting in the catalog. This is a positive baseline, but it does not replace review of the actual function bodies, owners, grants, and dependency graph.

Complete function bodies, trigger dependency ordering, and stable DDL export still need to be assembled before a DEV bootstrap can be built.

## Required reconstruction sequence

1. Export catalog definitions in bounded batches: table columns/defaults, primary/unique/foreign/check constraints, indexes, custom types, sequences, views, grants, RLS enablement, and policies.
2. Export all public and private function definitions, including SECURITY DEFINER flags, owners, grants, and fixed `search_path`. Initial metadata confirms 107 SECURITY DEFINER functions, all with fixed `search_path`; bodies and owner/grant details remain to be reviewed.
3. Export trigger definitions and their referenced functions, preserving event timing/order and dependencies. The 61 trigger definitions and their referenced functions have now been read from the catalog; dependency-aware SQL packaging remains outstanding.
4. Recreate Storage bucket metadata and Storage object policies without copying object rows or files.
5. Recreate the Realtime publication membership.
6. Retrieve and version the two deployed Edge Function sources and identify their required secrets. Do not copy secret values into Git.
7. Compare the reconstructed schema with repository migrations and document each divergence before applying anything.
8. Apply the reviewed, ordered schema to DEV only; then verify table/column/constraint/index/policy/function/trigger counts and run backend smoke tests.
9. Only after DEV passes, configure a Preview-only environment to use DEV. Production environment variables remain unchanged.


## Reconstruction progress — catalog batch 3 (function metadata and object inventory)

A read-only catalog query inspected metadata for all 117 functions in public and private. Function source text was deliberately not emitted because one Production function contains a previously identified hardcoded push-authentication secret. Instead, the pass captured identity signatures, return types, languages, owners, SECURITY DEFINER flags, volatility/strictness, per-function settings, ACL text, definition lengths, and MD5 fingerprints. Fingerprints are integrity identifiers, not source backups.

| Schema | Functions | SECURITY DEFINER | SECURITY INVOKER | Owner(s) | Missing explicit search_path |
|---|---:|---:|---:|---|---:|
| private | 53 | 52 | 1 | postgres only | 0 |
| public | 64 | 55 | 9 | postgres only | 0 |
| **Total** | **117** | **107** | **10** | **postgres** | **0** |

All 117 functions have function-level configuration metadata; all 107 SECURITY DEFINER functions have an explicit search_path. Five private functions have a NULL ACL catalog field (PostgreSQL default ACL behavior); remaining functions have explicit ACL entries. ACL strings were retrieved, but must be normalized into explicit GRANT/REVOKE DDL and reviewed before replay. Function bodies have not yet been exported into a restorable artifact.

The catalog dependency query returned three explicit pg_depend references from private helpers to auth.uid(). PostgreSQL does not record every SQL/PLpgSQL body reference as a complete dependency graph, so this is not a full runtime dependency map. Function bodies still need a secret-safe reviewed export and dependency analysis before DDL ordering.

The public/private object inventory found no standalone views, materialized views, sequences, enum types, domain types, or range types. The 43 public tables were the only table-like application relations reported by the relkind check. This does not imply there are no internal/system types or sequences outside these application schemas.

### Secret-safe function source handling

Do not copy the raw body of public.dispatch_yatut_push_notification() into chat output, a Git commit, or a generic dump: the previously inspected Production definition contains a hardcoded shared push secret. The secret is considered compromised and must be rotated through a coordinated Edge Function + database change under separate approval. For the rebuild record, preserve only a sanitized implementation and non-secret metadata/fingerprint. Other function bodies must also be scanned for embedded credentials before they are committed.

### What this batch establishes

- Function count, schema, owner, security mode, settings, ACL metadata, signature, return type, and source fingerprint are catalog-verified.
- It does not provide restorable function source SQL or a complete runtime dependency graph.
- No schema, function, grant, secret, or application data was changed in Production or DEV.


## Reconstruction progress — catalog batch 4 (constraints, policies, indexes, grants)

A second read-only pass enumerated public constraint definitions, policy expressions, per-table object counts, and table-level grants. The complete 205-row constraint result and 105-row policy result exceed the safe single-response inspection window, so they are not yet treated as a complete restorable export. The output was partially truncated by the retrieval interface; remaining definitions must be fetched in bounded table batches before packaging SQL.

The per-table catalog pass confirms the distribution is spread across the 43 public tables. In particular, two RLS-enabled tables have no policies: nearby_place_history and user_sanctions. This is not automatically a defect: without grants, access may be intentionally restricted to privileged server paths. Their effective role grants and application access paths must be checked before reconstructing.

The role_table_grants catalog shows broad table-level grants in Production, which makes RLS a critical part of the access boundary:

| Grantee | Tables with SELECT grant | Tables with INSERT grant | Tables with UPDATE grant | Tables with DELETE grant |
|---|---:|---:|---:|---:|
| anon | 40 | 40 | 40 | 40 |
| authenticated | 41 | 37 | 35 | 37 |
| service_role | 43 | 43 | 43 | 43 |
| postgres | 43 | 43 | 43 | 43 |

These are information_schema table-grant counts, not a statement that every role can read or modify every row. RLS policies, role inheritance, column-level grants, and API exposure settings still determine effective access. In particular, anon has broad table grants on 40 tables but only two anon SELECT policies in the public policy inventory; this is a reason to preserve and test RLS exactly, not to infer that all those tables are anonymously readable. The role_table_grants view does not include inherited grants from PUBLIC, so this is not a complete privilege graph.

Index totals remain 131: 43 primary indexes, 17 additional unique indexes, 12 partial indexes, and 2 expression indexes. Constraint totals remain 205: 43 primary keys, 87 foreign keys, 9 unique constraints, and 66 checks. The policy inventory remains 105, with 103 authenticated policies and 2 anon SELECT policies. Definitions and grants are not yet packaged as SQL.

No Production or DEV schema, grant, policy, function, secret, or application data was changed.

## Current gate

**Blocked — schema reconstruction is incomplete.** This inventory is not a restorable SQL dump. The counts above are verified catalog facts, not proof that the DEV project is ready. The next implementation step is to extract complete constraint/index/policy/function/trigger definitions and reconcile them against the repository migration history.
