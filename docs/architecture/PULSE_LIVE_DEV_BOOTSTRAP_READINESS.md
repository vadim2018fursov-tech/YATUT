# YATUT-DEV PULSE LIVE Bootstrap Readiness

Status: preparation only. No database objects, data, secrets, or Edge Functions have been created or changed.

## Target boundary

- Supabase project: `YATUT-DEV`
- Project ref: `arsneidymkshhwbhfedg`
- Region: `eu-central-1`
- Production project ref: `yqskwqahmkeiconsrhoy` — explicitly out of scope.
- Do not run migrations, deploy functions, or configure secrets until the owner explicitly approves the DEV schema bootstrap.

## Current DEV state (read-only inspection, 2026-12-26)

- Project status: `ACTIVE_HEALTHY`
- PostgreSQL: `17.12.0.012`
- Public tables: 0
- Edge Functions: 0
- Applied migrations: 0

The project is an empty Supabase project, not a clone of the application's current backend. Deploying PULSE LIVE functions alone would fail because their required tables and relationship data do not exist.

## PULSE LIVE database dependencies

Migration: `supabase/migrations/20261201000000_pulse_live_core.sql`

Creates:
- `public.pulse_live_streams`
- `public.pulse_live_chat_messages`
- `public.set_pulse_live_updated_at()`
- `public.can_view_pulse_live_stream(uuid)`
- `public.send_pulse_live_chat_message(uuid, text)`
- RLS policies, indexes, trigger, and optional Realtime publication entries.

Requires these pre-existing application objects:
- `public.profiles(id)`
- `public.blocks(blocker_id, blocked_id)`
- `public.follows(follower_id, following_id)`
- `public.friendships(user_id, friend_id)`
- Supabase `auth.uid()` and the `supabase_realtime` publication (publication membership is guarded).

The Edge Functions also query `blocks`, `follows`, and `friendships` through the service-role client. Their exact column names and semantics must be verified against the app's authoritative migrations/schema before deployment.

## Required Edge Functions and configuration

- `pulse-live-control`: caller JWT verification enabled in `supabase/config.toml`; function independently validates the Supabase user.
- `pulse-live-webhook`: gateway JWT verification disabled because LiveKit signs webhook requests; verify signature in function.
- `pulse-live-reconcile`: gateway JWT verification disabled; requires exact `Authorization: Bearer <PULSE_LIVE_CRON_SECRET>` check in function.

Required secrets:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (control)
- `SUPABASE_SERVICE_ROLE_KEY`
- `LIVEKIT_API_URL`
- `LIVEKIT_WS_URL` (control)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `PULSE_LIVE_CRON_SECRET` (reconcile)

Never commit secret values. Do not copy Production secrets into DEV without explicit authorization and confirmation that the provider credentials are intended for DEV.

## Safe bootstrap sequence (not yet authorized)

1. Inventory all existing application migrations and identify the minimum dependency-complete schema for profiles, blocks, follows, and friendships.
2. Verify those migrations are suitable for an empty DEV project; identify auth/storage/extension dependencies and any production data assumptions.
3. Create an explicit DEV-only migration plan and test SQL ordering without applying it.
4. After explicit approval, apply only the reviewed migrations to DEV.
5. Verify table columns, foreign keys, RLS, grants, and required RPCs using read-only catalog queries.
6. Deploy the three PULSE LIVE functions to DEV and configure only DEV-scoped secrets.
7. Test host start/stop, viewer join, block/unfollow/privacy revocation, webhook retries, and scheduled reconciliation.
8. Confirm no request, key, or deployment targets Production.

## Operational limitations

- The GitHub Actions scheduled workflow is stored on the integration branch. GitHub scheduled workflows run from the repository's default branch, so automatic scheduling is not active until the workflow reaches that branch.
- Do not merge to `main` or deploy Production as part of this bootstrap.
- Do not claim LIVE viewer revocation is continuously enforced until the DEV migration, function deployment, schedule, and runtime tests have all passed.


## Migration inventory review (read-only, 2026-12-26)

Repository inventory on `integration/yatut-all-changes` contains 44 SQL migration files plus `supabase/schema.sql`.

### Important finding: there is no complete clean-install baseline

`supabase/schema.sql` labels itself as the original bootstrap and explicitly says it is not a complete snapshot of the current production database. It creates only these seven core tables:
- `profiles`
- `friend_requests`
- `friendships`
- `posts`
- `comments`
- `post_reactions`
- `notifications`

It does not create `blocks`, `follows`, `communities`, `conversations`, or `messages`. Those objects are referenced by application migrations, functions, or features elsewhere in the repository. The original bootstrap also contains broad legacy RLS policies (for example, authenticated profile reads and unrestricted comment reads), so it must not be treated as a production-ready security baseline without a separate policy review.

### Migration groups observed

- Profile onboarding, username checks, and badge flags.
- Events, event participants/likes/invites, event conversations, and event feed functions.
- Nearby places, reviews, place history, moderation, and map/event links.
- Admin center and user sanctions.
- PULSE media, reactions, comments, views, shares, feedback, watch signals, and notifications.
- Native push token storage and chat summary performance.
- Message send idempotency.
- PULSE LIVE tables, RLS, visibility and chat RPC.
- Profile detail persistence and profile badge/milestone registry.

### Specific blockers for a fresh DEV bootstrap

1. The PULSE LIVE migration depends on `profiles`, `blocks`, `follows`, and `friendships`. The original bootstrap supplies only `profiles` and `friendships` from this set.
2. The latest profile badge/milestone migration creates a trigger on `public.follows` and queries `profiles.founder`. The original bootstrap does not create `follows` and its profile definition does not include `founder`.
3. Events migrations reference `public.communities` and alter `public.conversations`; neither table is created by the original bootstrap.
4. Message idempotency alters `public.messages`; the original bootstrap does not create it.
5. The repository's migration directory contains additive feature migrations, not a single ordered, dependency-complete clean-install baseline. Applying all 44 files to an empty project is unsafe until missing prerequisites, external/manual objects, and historical ordering are reconciled.

### Recommended next technical task

Build a dependency matrix for every migration against the authoritative current app schema and code usage. Separate:
- schema prerequisites that can be created empty in DEV;
- auth/storage/extension setup;
- data backfills that require existing users or rows;
- legacy migrations that assume tables already exist;
- migrations that are optional for PULSE LIVE and should not be part of its minimum bootstrap.

Do not apply `supabase/schema.sql` or the 44 migrations as a batch. No SQL was executed and no DEV/Production schema was changed during this inventory.


## Application-code dependency cross-check (read-only, 2026-12-26)

Cross-checked the PULSE LIVE migration and Edge Functions against:
- `src/services/pulseLiveService.js`
- `src/services/socialBackendService.js`
- `supabase/functions/pulse-live-control/index.ts`
- `supabase/functions/pulse-live-webhook/index.ts`
- `supabase/functions/pulse-live-reconcile/index.ts`

### Exact minimum database contract for PULSE LIVE

| Object | Required columns / relation | Used by |
|---|---|---|
| `profiles` | `id` PK; LIVE profile joins additionally read `username, full_name, avatar_url, verified` | FK, client profile joins |
| `blocks` | `blocker_id, blocked_id` UUID user references | SQL visibility function, webhook, reconciler, social client |
| `follows` | `follower_id, following_id` UUID user references | SQL visibility function, webhook, reconciler, profile milestone trigger |
| `friendships` | `user_id, friend_id` UUID user references | SQL visibility function, webhook, reconciler |
| `pulse_live_streams` | created by LIVE migration; host FK to profiles | client, control, webhook, reconciler |
| `pulse_live_chat_messages` | created by LIVE migration; stream and author FKs | client and chat RPC |

The code uses directional follow semantics: a viewer is allowed to watch a `followers` stream only when `follows.follower_id = viewer_id` and `follows.following_id = host_id`. Friendship checks are symmetric. Block checks are also symmetric and deny viewing if either user blocked the other.

### Confirmed missing prerequisites in repository migration inventory

- No migration in the 44-file inventory creates `public.blocks`. Its required columns are nevertheless used by social client code and all three PULSE LIVE access paths.
- No migration in the inventory creates `public.follows`. Its required columns are used by social client code, LIVE visibility, and the latest follower-milestone trigger.
- The original bootstrap creates `friendships(user_id, friend_id)`, which matches the LIVE SQL visibility function and Edge Function checks.
- The original bootstrap creates `profiles(id, username, full_name, avatar_url, verified, ...)`, which supplies the fields used in LIVE profile joins. However, the later badge migration additionally expects `profiles.founder`; that field is not in the original bootstrap. It is not required by PULSE LIVE itself.
- `pulse_live_streams` and `pulse_live_chat_messages` are created by the LIVE migration and their foreign keys point to `profiles`.

### Deployment implications

1. Do not deploy PULSE LIVE schema until the canonical definitions and constraints for `blocks` and `follows` are recovered from the authoritative backend source. Guessing their delete behavior, uniqueness, or RLS would risk changing social graph semantics.
2. The LIVE minimum schema does not require `communities`, `conversations`, `messages`, events, Nearby, or PULSE media tables. Those are separate product modules and must not be included in a minimal LIVE bootstrap merely because other migrations mention them.
3. The profile badge/milestone migration is not part of the LIVE minimum. Do not apply it to empty DEV until `profiles.founder`, `follows`, trigger behavior, and its backfill assumptions are separately resolved.
4. The PULSE LIVE client uses the PostgREST embedded relation names `pulse_live_streams_host_user_id_fkey` and `pulse_live_chat_messages_author_id_fkey`. Preserve those generated FK names (or update the client query consistently) when designing any replacement schema.
5. The client reads LIVE chat through the table and sends through `send_pulse_live_chat_message`; direct client table writes remain intentionally revoked.

### Current conclusion

A minimal PULSE LIVE schema can be isolated from the rest of the app, but it cannot yet be safely bootstrapped from repository SQL alone because canonical `blocks` and `follows` table definitions are absent from the migration inventory. This is a source-of-truth gap, not a reason to invent replacement tables.

No SQL was executed. No DEV or Production schema, data, secrets, or Edge Functions were changed.


## Historical source recovery for blocks/follows (read-only, 2026-12-26)

Follow-up investigation checked:
- the full Git tree of the current integration branch;
- all 44 SQL migrations on the integration branch;
- the original `supabase/schema.sql` and its available file history;
- the `main` branch schema and migration tree;
- historical PULSE LIVE development branches (`feat/pulse-live-sfu-architecture` and `feat/pulse-live-client-sdk`);
- repository-wide GitHub code search for the expected table/column definitions.

### Result

No authoritative `CREATE TABLE public.blocks` or `CREATE TABLE public.follows` definition was found in the available repository history or checked branches. The original schema history contains the initial bootstrap and the later commit that marks it as historical; neither supplies these tables. The PULSE LIVE feature branches contain queries against the expected columns, not the source table definitions.

This means the following are known from usage, but are not enough to reconstruct the canonical schema safely:
- `blocks(blocker_id, blocked_id)`: both directions are checked; the relationship is treated as a block if either side blocked the other.
- `follows(follower_id, following_id)`: directional relationship; follower is the actor and following is the target.
- Both columns in each relation are expected to identify application users, but canonical FK actions, uniqueness rules, timestamps, indexes, grants, and RLS policies remain unverified.

### Next safe route

Obtain a schema-only export or migration history from the authoritative Supabase project/source repository, with secrets and user data excluded. Alternatively, explicitly approve designing new DEV-only replacement tables after reviewing a written proposal. A replacement proposal must be labeled as a new design, not as recovered original schema, and must specify FKs, delete behavior, uniqueness, indexes, grants, RLS, and compatibility with all social-graph queries/triggers.

Do not apply guessed DDL. No database queries that mutate state, migrations, deployments, or secret changes were performed during this recovery.


## Authoritative Production catalog recovery: blocks/follows (read-only, 2026-12-26)

The repository search did not contain the original DDL. To close the source-of-truth gap, the live Production PostgreSQL catalogs were inspected using read-only catalog queries only. No application rows were selected, and no schema/data writes were performed.

### Canonical table structure observed in Production

`public.blocks`
- Columns: `blocker_id uuid NOT NULL`, `blocked_id uuid NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`.
- Primary key: `(blocker_id, blocked_id)`.
- Check: `blocker_id <> blocked_id`.
- Foreign keys: both user columns reference `profiles(id) ON DELETE CASCADE`.
- Additional index: `blocks_blocked_idx(blocked_id, created_at DESC)`.
- RLS enabled; not forced.
- SELECT policy for authenticated: a user may read a row when their `auth.uid()` is either the blocker or blocked user.

`public.follows`
- Columns: `follower_id uuid NOT NULL`, `following_id uuid NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`.
- Primary key: `(follower_id, following_id)`.
- Check: `follower_id <> following_id`.
- Foreign keys: both user columns reference `profiles(id) ON DELETE CASCADE`.
- Additional index: `follows_following_idx(following_id, created_at DESC)`.
- RLS enabled; not forced.
- SELECT policy for authenticated: rows are visible only when neither the viewer-to-follower nor viewer-to-following relationship is blocked, via `private.users_blocked(auth.uid(), ...)`.

### Related Production behavior that must not be silently omitted

- `private.users_blocked(uuid, uuid)` is a SECURITY DEFINER helper with a fixed `public, private` search path. It returns true for a block in either direction.
- Both tables have a BEFORE INSERT/UPDATE/DELETE trigger calling `private.enforce_active_actor()`, which rejects mutations from a signed-in account that is not active.
- `follows` additionally has AFTER INSERT notification creation and AFTER DELETE cleanup triggers. These call private notification/profile helpers and modify `public.notifications`.
- The exact helper/trigger dependencies are part of the full social-graph feature, not required by the PULSE LIVE read-only checks alone. A DEV-only PULSE LIVE bootstrap must not copy triggers without also reviewing and supplying their dependencies.
- Do not copy broad table grants from a catalog dump blindly. RLS policies, function execution grants, and the intended write path (validated RPCs) must be considered together. The live schema uses a validated-RPC mutation model for social graph writes.

### Migration-history drift discovered

- Production reports 67 applied migration-history entries.
- The integration branch contains 44 SQL migration files.
- Matching by migration name after stripping the repository's date prefix leaves 42 Production migration names with no same-named SQL file in the repository. Conversely, 19 repository migration files have no same-named entry in Production migration history.
- The mismatch includes the original social foundation, follow/block creation and enforcement, and later security hardening migrations. This confirms that the checked-in migration directory is not a complete authoritative replay of Production history.
- Some files may represent equivalent work under a different name/version; names alone do not prove semantic equivalence. A complete reconciliation needs content-level mapping, not a bulk apply.

### Conclusion and next safe step

The exact structural contract for `blocks` and `follows` is now recovered from Production's system catalogs. This resolves the previous unknown-column/constraint issue, but it does not make the repository migrations replayable as a whole.

Prepare a DEV-only, minimal schema proposal using the recovered table definitions and the exact PULSE LIVE dependencies. Keep social notification/account-state triggers out of that minimal scope unless their helper dependencies are separately reviewed. Then compare the proposal against YATUT-DEV (currently empty) and request explicit approval before applying any DDL.

Production was queried read-only. No Production or DEV schema/data was changed; no functions were deployed and no secrets were modified.

## Additional static review — reconciliation batch ceiling (2026-12-26)

A source review of `supabase/functions/pulse-live-reconcile/index.ts` found that three independent scans are hard-capped at 100 rows per invocation:

- active LIVE streams used for connected-viewer privacy revalidation;
- disconnected LIVE streams eligible for reconnect-grace evaluation;
- abandoned `created` streams eligible for expiry.

The active-stream cap is security-relevant: if more than 100 LIVE streams exist, the remaining rooms are not checked during that invocation. Because the query has no cursor or pagination and the scheduled workflow runs repeatedly, the same first result set may be revisited while later streams remain unchecked. The disconnected and abandoned scans can likewise accumulate stale rows beyond the cap.

This is a static code finding, not evidence that the deployment currently has more than 100 streams. No database or runtime data was queried for this finding.

Required remediation before enabling the scheduled reconciler:
1. Replace each silent fixed-size scan with bounded, deterministic pagination or a durable rotating cursor.
2. Keep a per-invocation execution budget so a large number of rooms cannot exceed the workflow timeout.
3. Return scan counts and a `hasMore`/continuation indicator; log incomplete work explicitly.
4. Add tests with more than one batch of rows and verify that every row is eventually processed across invocations.
5. Preserve fail-closed viewer removal and per-room/per-participant error isolation.

No code, database, secrets, deployment, or paid service was changed in this review.

## Reconciler pagination remediation committed (2026-12-26)

The integration-branch source now uses deterministic UUID keyset pagination (ORDER BY id ASC, pages of 100, then id > last_id) for all four scans:
- active LIVE streams for viewer-access revalidation;
- disconnected LIVE streams;
- abandoned created streams;
- recently ended streams for orphan-room cleanup.

The response now includes scannedRows counters for all four scans. The previous silent per-query 100-row truncation has been removed.

Implementation:
- File: supabase/functions/pulse-live-reconcile/index.ts
- Commit: d0ab11f22620871ccf198dfbe79a144a29a96613
- Verified by fetching the committed file from integration/yatut-all-changes; helper and four paginated scan call sites are present.

Limitations still requiring verification:
- Pagination is exhaustive within a successful invocation, but processing time grows with the number of rooms/participants. The GitHub workflow currently has a 40-second curl maximum and a 3-minute job timeout; a large dataset could time out before the full scan completes. If that happens, the next scheduled invocation starts from the first page again. Before enabling the scheduler at scale, measure runtime and introduce a durable continuation cursor or a bounded resumable job design if needed.
- No Deno typecheck, unit test, Supabase Edge Function deployment, or LiveKit runtime test has been run. Do not describe this fix as runtime-verified.
- No database schema/data, secrets, Production, main, or paid services were changed.


## DEV minimum schema applied and verified (2026-12-26)

Owner approval was received for the minimal schema in YATUT-DEV only. The target was rechecked as `arsneidymkshhwbhfedg` / `ACTIVE_HEALTHY` before DDL. No Production project was used for writes.

Applied DEV migration history:
- `20261226090607_yatut_dev_minimum_live_bootstrap`
- `20261226090610_pulse_live_core`
- `20261226090634_pulse_live_private_visibility_helper`

The bootstrap creates only the PULSE LIVE dependency slice: profiles with Auth FK and new-user provisioning trigger, friendships, blocks, follows, private block helper, read-only RLS policies and explicit client grants. The existing PULSE LIVE core migration then creates streams/chat tables, lifecycle constraints, indexes, visibility and chat RPC, and adds both tables to Realtime.

A follow-up hardening migration moves the visibility SECURITY DEFINER helper from exposed `public` into `private`, pins `search_path = ''`, and updates RLS policies and the chat RPC to use it. The chat RPC remains in `public` intentionally because the client calls it through PostgREST; only `authenticated` can execute it, and `anon` cannot. Supabase's security advisor now reports only that intentional RPC warning.

Post-apply checks:
- Six expected public tables exist with RLS enabled.
- Both PULSE LIVE tables are in `supabase_realtime`.
- Expected PostgREST relationship FK names are present.
- All six tables contain zero rows. No production users, relationships, streams, or chat messages were copied or created.
- anon has no SELECT on profiles, no private schema USAGE, and no EXECUTE on LIVE functions. authenticated has only SELECT grants for these tables; writes remain closed.
- Security advisor: one intentional warning for `public.send_pulse_live_chat_message(uuid,text)`.
- Performance advisor: unused-index INFO only, expected because all tables are empty.
- Auth provisioning trigger exists but has not been exercised by creating a test Auth user.

Still pending: DEV Edge Function deployment, DEV-only secrets/LiveKit configuration, Deno checks, authenticated runtime tests, and actual stream start/stop. No paid service or secret was added. Production, `main`, and production deployment remain untouched.


## LiveKit free-tier and function deployment review (read-only, 2026-12-26)

Reviewed the current official LiveKit pricing and quota documentation before requesting any account setup or deployment.

### Free Build plan suitability for initial PULSE LIVE tests

The official pricing page currently lists the Build plan at $0/month. Its published real-time allowances include:
- 5,000 WebRTC participant connection minutes per month;
- 100 concurrent end-user/agent connections;
- 50 GB downstream data transfer;
- 2 concurrent ingress requests and 2 concurrent egress requests.

The 5,000 WebRTC minutes are participant-connection minutes, not broadcast wall-clock minutes. For example, one host plus 10 viewers connected for 60 minutes consumes 660 participant minutes. Allowances are hard caps on the free plan; new operations fail after the relevant allowance is exhausted rather than generating overage charges. Usage is shared across the account's free projects.

This is sufficient for controlled DEV smoke tests and a small initial test group, but not an unlimited free production video platform. Usage must be monitored in the LiveKit project dashboard. Recording/export and external RTMP/HLS workflows have separate quotas and are not assumed to be enabled for this stage.

Official references:
- https://livekit.com/pricing
- https://docs.livekit.io/deploy/admin/quotas-and-limits/

### Self-hosting assessment

LiveKit's media server is open source, but self-hosting is not automatically cost-free: public WebRTC deployment requires a reachable server, public IP/network configuration, DNS, trusted TLS, and usually TURN support for reliable connectivity. The official deployment guide documents these infrastructure requirements. No free self-hosting host has been selected or provisioned.

Reference: https://docs.livekit.io/transport/self-hosting/deployment/

### Existing function source contract (read-only)

The integration branch already contains all three function sources:
- `pulse-live-control`: requires caller JWT verification; creates stream rows, starts/ends rooms, and issues host/viewer tokens.
- `pulse-live-webhook`: must have gateway JWT verification disabled because it validates LiveKit's webhook signature itself.
- `pulse-live-reconcile`: must have gateway JWT verification disabled because it validates `PULSE_LIVE_CRON_SECRET` itself.

The function source expects these LiveKit-specific values in DEV secrets:
- `LIVEKIT_API_URL` — HTTPS API endpoint for server-side RoomServiceClient calls;
- `LIVEKIT_WS_URL` — WSS endpoint returned to browser clients;
- `LIVEKIT_API_KEY`;
- `LIVEKIT_API_SECRET`;
- `PULSE_LIVE_CRON_SECRET` — independently generated high-entropy secret for the reconciler.

The source also reads `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; these must resolve to the YATUT-DEV project only. No key or secret value was read, created, copied, or stored in this review.

### Current deployment state and blockers

A read-only check of YATUT-DEV returned zero deployed Edge Functions. No LiveKit project credentials are configured in DEV. No function deployment, secret write, cron setup, or runtime request was made.

Next actions require owner approval:
1. Create or access a LiveKit Cloud Build project and confirm the dashboard shows the free $0 plan and current quotas. If account creation requests payment or a paid upgrade, stop.
2. Add only the LiveKit credentials and a separate cron secret to YATUT-DEV; never send secret values in chat or commit them to Git.
3. Deploy the three reviewed functions to YATUT-DEV with the JWT-verification settings above.
4. Configure the reconciler schedule only after the function endpoint and secret are verified.
5. Run authenticated host start/stop and viewer join tests, then test visibility and webhook/reconciliation behavior.

No Edge Functions, secrets, cron jobs, Production resources, GitHub Actions secrets, or paid services were changed during this review.
