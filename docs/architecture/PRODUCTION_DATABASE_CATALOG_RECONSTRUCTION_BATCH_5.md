# ЯТУТ — Production catalog reconstruction: batch 5

Audit date: 2026-12-26  
Production project: `YATUT` (`yqskwqahmkeiconsrhoy`)  
Repository branch: `integration/yatut-all-changes`

## Scope

Read-only catalog inspection only. Five bounded queries covered the 43 public application tables in groups of 8, 8, 8, 8, and 11 tables. For each group, the query retrieved catalog definitions for constraints, indexes, RLS policies, and RLS enabled/forced flags. No row data was selected. No schema, grant, policy, function, secret, or project setting was changed.

The results were reviewed in this session, but have not yet been assembled into a restorable SQL export. Do not treat this progress note as a schema dump.

## Confirmed structural state

- All 43 public tables have RLS enabled.
- RLS is not forced on any of the 43 tables.
- Catalog totals remain: 205 constraints, 131 indexes, and 105 RLS policies.
- Policy totals remain 103 policies for `authenticated` and 2 narrowly scoped SELECT policies for `anon`.
- The five table batches collectively included all 43 public tables, including the social graph, messaging, communities, events, nearby places, notifications, profiles, PULSE, saved items, stories, reports, sanctions, and settings.

## Effective grants: important clarification

A direct `has_table_privilege` check was run for `anon` and `authenticated` on all 43 public tables. It confirms that broad grants in `information_schema.table_privileges` must not be interpreted as effective access to all tables or rows.

### Tables with restricted authenticated table-level privileges

| Table | Authenticated table-level privileges missing |
|---|---|
| `community_join_requests` | INSERT, UPDATE, DELETE |
| `community_posts` | UPDATE |
| `conversation_members` | UPDATE |
| `follows` | INSERT, UPDATE, DELETE |
| `friend_requests` | INSERT, UPDATE, DELETE |

These are table-level grants only; column grants, RLS predicates, and privileged server functions also contribute to the effective access model. Preserve the observed grants exactly during reconstruction rather than replacing them with blanket grants.

### Tables with no anon/authenticated table privileges

| Table | RLS policies | anon | authenticated | service_role |
|---|---:|---|---|---|
| `nearby_place_history` | 0 | no table privileges | no table privileges | SELECT/INSERT/UPDATE/DELETE |
| `user_sanctions` | 0 | no table privileges | no table privileges | SELECT/INSERT/UPDATE/DELETE |

This resolves the earlier question about the two RLS-enabled tables with no policies: current effective table privileges deny both `anon` and `authenticated` access. Their no-policy state is consistent with privileged server-only access. Their server-side callers and service-role use still need to be checked before finalizing the rebuild.

### Nearby places

`nearby_places` has one authenticated SELECT policy and authenticated has SELECT only. `anon` has no table privileges. The policy permits approved places or rows owned by the current user. This is materially different from the broad table-grant pattern seen on many other public tables.


### Critical profile-column permission finding

A direct `has_column_privilege` check found that both `anon` and `authenticated` have SELECT/UPDATE privileges at the column level for all 16 current `profiles` columns. The authenticated RLS policy on profiles is an owner-row policy (`id = auth.uid()` in both USING and WITH CHECK); it does not restrict which columns the owner may update.

The only non-internal trigger on `profiles` is `enforce_active_actor`, which calls `private.enforce_active_actor()`. Its inspected body only rejects writes by accounts that are not active; it does not protect system-managed profile fields.

Consequently, an authenticated user appears able to update their own `verified`, `founder`, `early_user`, and `onboarding_completed_at` fields through the table API, subject to the existing own-row RLS policy. This is a high-priority authorization flaw in the current Production grant/policy combination. The anon role has no matching profile UPDATE policy, so the broad column grant alone does not establish anon row access.

The integration branch already contains candidate migrations to revoke broad UPDATE and re-grant only safe profile columns, but Production has not received them. Do not deploy profile code that assumes those protections are active until a reviewed migration has been separately approved and applied. Keep this finding open for a dedicated remediation/test pass; no Production change was made during this audit.

### Anonymous grants

The table-grant catalog reports broad `anon` privileges on many public tables, but only two `anon` SELECT policies exist in the public policy inventory (the public PULSE media/comments policies). RLS is enabled on all public tables. Do not infer anonymous row visibility or write capability from table grants alone; verify role membership, policy command coverage, column grants, and API exposure settings.

## Remaining work

1. Convert the bounded catalog results into reviewed, stable SQL for constraints, indexes, policies, and grants.
2. Inspect column-level grants for sensitive tables, especially `profiles`, and preserve them separately from table-level grants.
3. Trace privileged callers for `nearby_place_history` and `user_sanctions`.
4. Reconcile all definitions with migration history and dependency order.
5. Only after a reviewed bootstrap is ready, request approval before applying it to DEV. Production remains untouched.

## Safety status

No Production or DEV schema, grants, policies, functions, secrets, or application data were changed. No SQL was applied to DEV or Production.


## Profile privilege remediation — regression test prepared

A follow-up catalog query inspected `pg_class.relacl` and `pg_attribute.attacl` for `public.profiles`. It confirms the current Production grants are table-level grants (column ACLs are NULL), not independent per-column grants. Therefore the candidate migration's `REVOKE UPDATE ON TABLE public.profiles` removes the broad table-level UPDATE grant; its subsequent explicit allow-list grants are the intended remaining update surface.

The candidate migration pair was cross-checked against `updateMyProfile()` in the integration branch:

- The profile PATCH payload writes `username`, `full_name`, `avatar_url`, `cover_url`, `bio`, `city`, `country`, `status`, `status_text`, and `updated_at`.
- It also writes `work`, `education`, and `interests`, which are granted by the subsequent profile-details migration.
- The proposed test additionally requires `id`, `created_at`, `verified`, `founder`, `early_user`, and `onboarding_completed_at` to remain non-updatable by `authenticated`, and checks that `anon` has no UPDATE on those protected columns.

A read-only regression script has been added at `supabase/tests/profile_system_fields_privileges.sql`. It uses PostgreSQL privilege-inspection functions only and performs no data or schema writes. It is intentionally not run against Production before the migration is approved and applied to an isolated test database.

**Verification status:** SQL test file was fetched back from GitHub and its content matched the committed version. Database execution remains pending; no claim is made that the Production vulnerability is fixed.


## Migration rollout preflight — 2026-12-26

A read-only check of `supabase_migrations.schema_migrations` found no Production migration-history entries with version prefix `20261226`. The three profile migrations in the integration branch are therefore not recorded as applied to Production.

The current Production `profiles` table has 2 rows:
- 2 rows currently have `early_user = true`.
- Exactly 1 of those is the first profile by `created_at ASC, id ASC`.
- The first profile is also the only current founder.
- Exactly 1 later profile currently has `early_user = true`.

**Data impact of migration `20261226000000_fix_early_user_badge_default.sql`:** if applied as written, it will set `early_user = false` for that one later profile and retain the flag for the first profile. This is a concrete data change, not merely a default change. It matches the migration's stated single-first-profile rule, but must be included in the rollout review because it removes one currently assigned badge.

**Schema compatibility gate:** Production currently has no `work`, `education`, or `interests` columns. The integration-branch profile client writes/selects these fields. Deploying that client before migration `20261226020000_persist_profile_details.sql` is applied would produce PostgREST schema errors. Conversely, applying the profile migrations without running the privilege regression test leaves the security change unverified.

Recommended eventual order in an isolated test database:
1. Apply the early-user default/reconciliation migration and verify the resulting badge assignment.
2. Apply the protected-column privilege migration.
3. Apply the profile-details columns migration.
4. Run `supabase/tests/profile_system_fields_privileges.sql`.
5. Test ordinary profile PATCH and confirm the response contains the persisted work/education/interests fields.
6. Only then consider a coordinated production rollout with explicit approval.

No migrations were applied to Production or DEV during this preflight. No user records were modified.

## PULSE LIVE — frontend/backend compatibility inspection

A read-only review of the integration-branch LIVE flow inspected `src/pages/PulseLiveStudio.jsx`, `src/services/pulseLiveService.js`, `src/styles/pulse-live-studio.css`, `supabase/functions/pulse-live-control/index.ts`, and `supabase/migrations/20261201000000_pulse_live_core.sql`.

### What the current client actually renders

- The studio contains a controlled title input (`value={title}`, `onChange={...}`, `maxLength={120}`) and a controlled description textarea.
- The title input is disabled only while the studio is busy or an active LIVE session is running. Its CSS gives it full width and standard border/background styling; there is no title-specific `display:none` or visibility rule in the inspected stylesheet.
- The client currently permits an empty title and substitutes `LIVE` before calling the create endpoint. The Edge Function itself requires a title between 1 and 120 characters.
- The start sequence is: create durable stream row → request start credentials → connect to LiveKit. A failure at any stage attempts to stop the created stream and displays the returned error.

This confirms that the title field is present in the checked integration-branch source. It does **not** prove that it is visible in the deployed site at runtime; that still requires a browser/device check against the correct preview build.

### Confirmed deployment dependencies

The client calls the Supabase Edge Function `pulse-live-control` and reads/writes `pulse_live_streams` and `pulse_live_chat_messages`, including RPC `send_pulse_live_chat_message`. The corresponding migration and Edge Function source exist in the repository, but the Production preflight already found that the two LIVE tables and the control function are absent from Production. The separate `YATUT-DEV` project is active but remains empty and unconfigured.

Therefore, the repository code alone is not sufficient to make LIVE operational. The feature remains blocked on a separately approved, isolated backend setup and configuration of LiveKit secrets. No migration, Edge Function deployment, LiveKit credential change, or Vercel deployment was performed in this inspection.

### Next safe verification sequence

1. Establish a preview environment that points only to the separate DEV project; do not reuse Production credentials.
2. Obtain explicit approval before creating the required DEV schema or deploying DEV Edge Functions.
3. Configure LiveKit credentials only after the user confirms that a free account/service path is available; stop if any payment or upgrade is requested.
4. In the isolated preview, verify that the title input is visible and accepts text, then test create → start → publish → viewer join → chat → end, including cleanup after injected failures.

Until those prerequisites are satisfied, do not claim PULSE LIVE is ready or ask the user to test it against Production.

## PULSE LIVE webhook race — code fix committed

A second read-only review of `pulse-live-webhook` found that a delayed `participant_joined` event previously cleared `host_disconnected_at` without checking whether the host was still present in the LiveKit room. If the host had already left and the join webhook arrived late, the stale event could erase the disconnect marker; the reconciler would then no longer select that stream for cleanup, potentially leaving a LIVE record stuck indefinitely.

The integration-branch webhook now:
1. Receives and verifies the LiveKit webhook signature as before.
2. On a host `participant_joined` event, queries the current LiveKit room participants.
3. Clears the disconnect marker only if the host identity is still present in the SFU.

The updated source was fetched back from GitHub and verified. This is a source-level fix only: no Edge Function deployment, database change, LiveKit call against a real room, or runtime test was performed. The fix remains pending isolated DEV verification before any deployment.

## PULSE LIVE follow-up reliability review — 2026-12-26

Additional code-only fixes were committed to the integration branch after reviewing delayed LiveKit events and failed room cleanup:

- `pulse-live-webhook`: a `room_finished` webhook no longer immediately changes a live stream to `ended`. Because webhook delivery may be delayed until after the host has recreated the same room, the handler now records/preserves the disconnect timestamp and lets the reconnect-grace reconciler verify the current SFU state before ending the stream.
- The webhook query now explicitly selects `host_disconnected_at`, so repeated room-finished events preserve the original grace-period start instead of resetting it.
- `pulse-live-reconcile`: missing LiveKit rooms are treated as having no participants, allowing an abandoned stream to finish reconciliation rather than repeatedly failing on participant lookup.
- `pulse-live-reconcile`: recently ended streams (last 24 hours) are now scanned for leftover LiveKit rooms. If a room still exists, the reconciler retries deletion. This closes the previous gap where a failed room deletion after the durable status transition had no later retry path.

Verification performed:
- Both modified Edge Function files were fetched back from GitHub after each write and the expected code paths were confirmed.
- No Deno typecheck, unit test, LiveKit API call, Edge Function deployment, Supabase migration, scheduler configuration, or runtime test was performed.
- These are integration-branch source changes only. Production and YATUT-DEV remain untouched; no paid service was used.

Commits:
- `6a78ce1082cdc8aacda6c20304b960de65bc504c` — defer room-finished webhook state transition.
- `ab4a7aa776c6a762bee60a6b6e0d7b6e6a79027b` — retry orphan LiveKit room cleanup.
- `03802436e6494baa11a36b0c5f2d6dd99d2beaf2` — preserve disconnect grace timestamp in webhook lookup.

### PULSE LIVE host-disconnect race follow-up — 2026-12-26

A further event-ordering race was identified in `participant_left`: the webhook could inspect the SFU while the host was absent, then the host could reconnect before the webhook persisted `host_disconnected_at`. In that ordering, the later write could leave a stale disconnect marker even though the host was already back.

The integration-branch handler now performs a second LiveKit participant snapshot immediately after writing the marker. If the host is present, it clears only the exact marker timestamp written by that invocation. The timestamp predicate prevents this compensating update from clearing a newer disconnect marker written by another event.

Verification:
- The updated webhook source was fetched back from GitHub.
- Confirmed the post-write participant recheck and exact timestamp conditional clear are present.
- No Deno typecheck, unit/integration test, LiveKit API call, function deployment, or database migration was run.
- Production and YATUT-DEV remain untouched.

Commit: `40403874bb669db1031f4331d499aa1d42b35b77`.

### PULSE LIVE chat/status serialization and cleanup isolation — 2026-12-26

Further code review identified two reliability gaps:

- The chat RPC previously read the stream status without locking the stream row. A concurrent host end/reconciler update could race with the subsequent chat insert. The migration source now locks the stream row with `SELECT ... FOR UPDATE` before checking status and inserting. The status guard uses `IS DISTINCT FROM 'live'`, so a missing stream is rejected explicitly as well.
- The orphan-room cleanup loop previously allowed one LiveKit API failure to abort the entire reconciliation request. Cleanup is now isolated per stream; failures are counted and logged while the reconciler continues with other ended streams. A later run can retry failed rooms.

Verification:
- Updated migration and Edge Function files were fetched back from GitHub.
- Confirmed the row lock, null-safe status guard, and per-stream cleanup error handling are present.
- No migration was applied; no database or LiveKit runtime test, Deno typecheck, function deployment, or scheduler configuration was performed.
- Production and YATUT-DEV remain unchanged. No paid services used.

Commits:
- `3a051efbacd32161b6b9eb36db04f07d73772538` — lock stream row during chat send.
- `81ee2e6a0435fc34f14eee378168f2545d63e21e` — isolate orphan cleanup failures.
- `7df388ab3054f20a8c9c68112cc3d98f97ab700a` — reject chat sends for missing/non-live streams.


### PULSE LIVE authorization and chat review — 2026-12-26

A focused source review covered the LIVE visibility function, stream/chat RLS policies, chat RPC privileges, client data access, and the Edge Function join/start/end paths.

Confirmed in the integration-branch source:
- Stream and chat tables have RLS enabled; authenticated users have SELECT only at table level. Direct client writes are not granted.
- Stream visibility is evaluated server-side: public, followed-by-host, mutual friendship, or host-only private; either-direction blocks deny access. Non-live streams are not visible to viewers.
- The visibility helper is SECURITY DEFINER but has a fixed search_path, rejects a null auth.uid(), and has EXECUTE revoked from PUBLIC/anon with an explicit authenticated grant.
- The chat RPC is SECURITY DEFINER, rejects unauthenticated callers, validates body length, has EXECUTE revoked from PUBLIC/anon, and applies a per-user transaction advisory lock plus a 5-message/10-second limit.
- The client reads through the Supabase Data API and sends messages only through the RPC; no direct chat INSERT path was found in pulseLiveService.js.
- The Edge Function validates the Supabase access token with auth.getUser. Viewer tokens are subscribe-only; host tokens can publish. user_metadata is used only for the LiveKit display name, not for authorization. Host-only start/end operations compare the verified user ID with host_user_id.

Race found and fixed in source:
- The chat RPC originally checked visibility before waiting for the stream-row lock. A concurrent visibility change or block/unfollow could complete while the RPC waited, allowing a message to be inserted based on the stale pre-lock decision.
- The RPC now rechecks can_view_pulse_live_stream after acquiring the stream lock and confirming the stream is still live. This keeps the initial check as a fast rejection while making the final authorization decision against the locked stream state and latest statement snapshot.

Residual limitation:
- A viewer's already-issued LiveKit token remains valid for up to one hour. A later block or visibility change does not automatically revoke a token already issued or forcibly remove that participant from the SFU room. This requires a separate disconnect/revocation strategy and runtime verification; do not treat the current RLS check as immediate revocation of existing media sessions.

Verification:
- The migration source was updated on the integration branch and must be fetched back to verify the committed version.
- No SQL was applied, no DEV or Production database was modified, no LiveKit token was issued, and no Deno/runtime test was run.


### PULSE LIVE connected-viewer revocation — code-only implementation

The remaining access-revocation gap was addressed in the integration branch:

- supabase/functions/pulse-live-webhook/index.ts: on each viewer participant_joined event, the server derives the viewer account from the signed LiveKit participant identity and rechecks the current stream state, visibility, block list, follow relationship, or friendship. Invalid identities and viewers who no longer qualify are removed from the LiveKit room immediately on join.
- supabase/functions/pulse-live-reconcile/index.ts: each reconciliation run now scans active LIVE rooms and revalidates connected viewers. Viewers who have lost access since joining are removed; relationship-check errors fail closed for that participant. Per-room and per-removal failures are logged so other rooms continue processing.
- Host identity remains separate and is not treated as a viewer. The client cannot choose the LiveKit participant identity because tokens are issued server-side after Supabase authentication.

Important operational dependency:
- This is not an instant push revocation at the exact moment a block or visibility change is saved. It takes effect on the next reconciliation run, while new unauthorized joins are rejected by the webhook. The previous audit found no configured scheduler, so a verified recurring trigger is still required before claiming ongoing revocation is active. Do not expose or deploy the reconcile endpoint without its PULSE_LIVE_CRON_SECRET and a trusted scheduler.
- No schema change is needed for this source-level revocation pass.

Verification:
- Both Edge Function files were fetched back from GitHub after their updates. Source checks confirmed the join-time access check, participant removal, active-room scan, and reconciliation result counters.
- No Deno typecheck, LiveKit runtime test, Edge Function deployment, scheduler setup, database migration, or data write was performed.
- Production and YATUT-DEV remain untouched; no paid service was used.


### PULSE LIVE reconciliation scheduler — prepared, not activated

A GitHub Actions workflow was added at .github/workflows/pulse-live-viewer-reconciliation.yml:
- Scheduled cadence: every 5 minutes (the minimum supported GitHub Actions schedule interval).
- Also supports manual workflow_dispatch.
- Uses only two GitHub Actions secrets: PULSE_LIVE_RECONCILE_URL and PULSE_LIVE_CRON_SECRET.
- Calls only the explicitly configured Supabase Edge Function URL; it does not contain a hardcoded project URL or credentials.
- Uses a bounded HTTP timeout and retries, and fails clearly if secrets are missing.

Activation constraints:
- GitHub scheduled workflows run only from the repository's default branch. Since this file is currently on integration/yatut-all-changes and the PR is not merged, the schedule is not active yet.
- The DEV project has not had the reconcile Edge Function deployed and has no configured function secrets. The workflow must not be pointed at Production.
- Before activation, deploy the function only to YATUT-DEV after separate authorization, configure its required server secrets, and set the two GitHub Actions secrets to the DEV function URL and matching cron secret. Do not put the Supabase service-role key in GitHub Actions.
- GitHub Actions usage is subject to account/repository minutes and billing limits. This workflow does not itself purchase a plan or enable paid usage; stop if GitHub presents an upgrade or payment prompt.

Verification:
- Workflow source was fetched back from the integration branch after creation.
- No workflow was run, no secrets were created or read, no Edge Function was deployed, no scheduler was activated, and no database was modified.


Scheduler follow-up verification:
- supabase/config.toml explicitly sets verify_jwt = false for pulse-live-reconcile, which is required because the function validates its own PULSE_LIVE_CRON_SECRET bearer header rather than a Supabase user JWT.
- The repository metadata confirms YATUT is public. GitHub documents standard GitHub-hosted runners as free and unlimited for public repositories; this avoids relying on private-repository included minutes. The workflow uses ubuntu-latest (standard runner), not a paid larger runner.
- Cron is offset to minute 2, 7, 12, ... 57 to avoid the top-of-hour load peak. The job has bounded request timeout/retry behavior.
- GitHub documents that scheduled workflows run only from the default branch, at a minimum interval of 5 minutes. This workflow remains on the integration branch; no merge to main was made.
