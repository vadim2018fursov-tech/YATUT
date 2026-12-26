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
