# PULSE LIVE — Architecture Decision Record

Status: Accepted for implementation planning  
Date: 2026-12-01  
Branch: feat/pulse-live-sfu-architecture

## Decision

Build PULSE LIVE around an SFU media plane, using LiveKit as the first SFU implementation. Do not ship a peer-to-peer mesh implementation as an intermediate production solution.

LiveKit is selected because its server is open source and the same core APIs are available in managed LiveKit Cloud and self-hosted deployments. The application must not depend on Cloud-only APIs for its core publish/subscribe flow. A provider adapter keeps the media implementation isolated so infrastructure can be moved or replaced without rewriting PULSE product logic.

## Why SFU

A host publishes one encoded audio/video stream to the SFU. The SFU forwards media to viewers and can adapt quality to each viewer's network. This avoids the host uploading a separate stream to every viewer, which makes a mesh topology unsuitable for a public social-network broadcast.

References:
- https://docs.livekit.io/reference/internals/livekit-sfu/
- https://docs.livekit.io/intro/about/
- https://docs.livekit.io/transport/self-hosting/

## Target architecture

1. **PULSE application layer (React + Capacitor)**
   - Creator flow: title, description, audience/visibility, camera and microphone selection, preview, start/end controls, reconnect state.
   - Viewer flow: join, adaptive playback, mute/quality controls, live chat, reactions, report/block, leave.
   - Keep the current PULSE navigation and visual language; replace demo LIVE cards and demo chat with server-backed state.
   - Keep uploaded clips and videos on the existing media pipeline. LIVE sessions are a separate domain object, optionally surfaced in the same PULSE feed.

2. **Live domain/control plane (Supabase)**
   - Supabase Auth remains the identity provider.
   - PostgreSQL stores stream metadata, visibility, lifecycle, host, moderation state, recording metadata and durable chat.
   - RLS enforces who can discover, view, join, moderate and manage each stream.
   - Supabase Realtime is for metadata/chat/presence notifications, not for transporting audio/video.
   - Edge Functions authenticate the caller, authorize the requested action and issue short-lived LiveKit access tokens. No LiveKit API secret or Supabase secret key is shipped to the browser/mobile bundle.

3. **Media plane (LiveKit SFU)**
   - WebRTC media transport; host publishes tracks; viewers subscribe.
   - Use simulcast/adaptive stream where supported, with conservative mobile defaults.
   - Separate room per live stream; room name is generated server-side and is not an authorization secret.
   - Provider interface owns connect/publish/subscribe/disconnect operations. LiveKit is the first adapter.
   - Start with one region close to the initial audience; multi-region and distributed self-hosting are later operations decisions, not app-level rewrites.

4. **Trusted lifecycle integration**
   - Server-authorized create/start/join/end operations.
   - Signed provider webhooks reconcile room/participant lifecycle and unexpected disconnects.
   - Idempotent state transitions prevent duplicate starts/ends and stale sessions.
   - A scheduled cleanup/reconciliation path closes orphaned sessions.
   - Host disconnect/reconnect grace period; distinguish temporary network loss from an intentional end.

## Data model (to be finalized against the existing schema before migration)

- `pulse_live_streams`: id, host_user_id, title, description, visibility, status, provider, provider_room_name, thumbnail_path, started_at, ended_at, last_activity_at, viewer_count, recording_status, recording_path, created_at, updated_at.
- `pulse_live_chat_messages`: id, stream_id, author_user_id, body, created_at, moderation_state.
- `pulse_live_moderation_events`: id, stream_id, actor_user_id, target_user_id, action, reason, created_at.
- Participant presence should be ephemeral/short-lived and reconciled from provider events; do not treat a client-written viewer counter as authoritative.

Before adding tables, inspect current PULSE tables, constraints, RLS conventions, Storage buckets and migrations. Reuse existing relationships where appropriate; do not duplicate profile, follow, block or notification systems.

## Authorization and security invariants

- Every Edge Function validates the Supabase user JWT and performs explicit ownership/role checks.
- Only the stream host and authorized moderators receive publish permissions. Viewers receive subscribe-only permissions.
- Private/follower-only streams are authorized server-side against the current relationship graph; never trust client-supplied role, user id, room name or visibility.
- Tokens are short-lived and scoped to one room and the minimum required grants.
- API secrets remain in server-side environment secrets. Never commit secrets or put them in VITE_* variables.
- Webhook signatures are verified before processing. Webhook handlers are idempotent.
- RLS is enabled for every exposed table. Updates require ownership checks in both USING and WITH CHECK. Realtime private-channel authorization must be explicit.
- Rate-limit stream creation, chat sends, joins and reports; enforce message length and moderation controls server-side.

## Cross-platform plan

The current project is React + Capacitor 8. Android already declares CAMERA and RECORD_AUDIO; iOS Info.plist already includes NSCameraUsageDescription and NSMicrophoneUsageDescription. These declarations do not by themselves prove that getUserMedia works inside the shipped WebViews.

Use the LiveKit JavaScript SDK for the shared web client only after a device spike verifies camera/microphone capture, background/foreground transitions, audio routing, Bluetooth, orientation, reconnect and playback on:
- Android: Google Pixel 9 Pro (and a lower/mid-tier Android device before broad release).
- iOS: a physical iPhone, not simulator-only testing.

If Capacitor WebView behavior is insufficient, implement a thin native LiveKit bridge using LiveKit's native iOS and Android SDKs behind the same application-level provider interface. Do not fork the whole LIVE UI per platform.

## Recording and external ingest

Keep recording and external RTMP/WHIP/SRT ingest as planned capabilities, but do not make them blockers for the first reliable live release. Recording/Egress and transcoding can add material infrastructure cost; enable only after storage, retention, consent, abuse handling and cost limits are defined. Persist recording metadata in the domain model so the feature can be added without changing the stream identity model.

## Rollout stages

A. Architecture and compatibility spike
- Inspect current schema, migrations, auth/session helpers, route props and native permission flow.
- Verify LiveKit JS SDK on actual Android/iOS devices.
- Establish provider interface and token service contract.
- No production database changes and no paid service activation.

B. Secure control plane
- Finalize schema and RLS against existing PULSE tables.
- Implement create/start/join/end/token Edge Functions and webhook verification.
- Add tests for host/viewer/moderator/private-stream authorization.

C. Media and UX
- Implement creator preview, publish, viewer subscribe, reconnect, audio controls and server-backed LIVE list.
- Replace all demo chat/viewer counts with persisted/reconciled data.
- Add moderation, reporting and block integration.

D. Production readiness
- Test poor networks, app backgrounding, interruptions, device changes, reconnects, duplicate requests, orphan cleanup and load.
- Add observability, quotas, rate limits, retention rules and cost alerts.
- Confirm provider/hosting plan and budget before activating production traffic.

## Cost and operational policy

No paid provider, VM, domain, TURN service, recording pipeline or production deployment may be activated without explicit approval. LiveKit Cloud's free Build allowance is a hard cap, not an unlimited free production tier. Self-hosting removes the managed-service bill but still requires paid compute, bandwidth, TLS, monitoring and operational ownership. The architecture keeps both deployment modes open.

## Acceptance criteria

- A user can create and start a real stream from Android and iOS.
- A viewer can join with subscribe-only permissions and receive live audio/video.
- Stream visibility is enforced by the backend, including direct-link attempts.
- Chat, reports, moderation and lifecycle state are server-backed; no demo data appears as live.
- Network loss and app interruptions have defined recovery behavior.
- No privileged key is present in client code or build artifacts.
- The same PULSE stream identity and application service contract work with managed or self-hosted LiveKit.
- Build, automated tests, security review and physical-device tests pass before merge to main.


## Confirmed repository/database findings (2026-12-01)

- The application is React 19 + Vite + Capacitor 8; there is no LiveKit SDK in the current package dependencies.
- The current Supabase client integration is REST/WebSocket based rather than `@supabase/supabase-js`.
- The existing `pulse_media.kind` constraint permits only `clip`, `video`, `moment`, and `wave`; it has no LIVE lifecycle. This supports keeping live sessions in a dedicated table and linking their cards into PULSE through a deliberate feed adapter rather than forcing ephemeral streams into uploaded-media rows.
- Existing related tables include `pulse_reactions`, `pulse_comments`, `pulse_views`, `pulse_share_events`, `pulse_creator_daily_metrics`, `pulse_watch_signals`, and `pulse_feedback`. Reuse their profile/creator identity and analytics conventions where appropriate.
- The inspected public tables have RLS enabled. New LIVE tables must preserve that standard and receive explicit policies; do not create broad authenticated read/write policies.
- The existing Android manifest already declares CAMERA and RECORD_AUDIO. The iOS Info.plist already has camera and microphone usage descriptions. Runtime permission prompts and actual WebView media capture still require physical-device validation.
- Existing LIVE UI is currently a mock presentation: it contains hard-coded demo chat, demo viewer counts and a preview placeholder. The create-media page explicitly disables LIVE publishing. Both surfaces must be replaced by real lifecycle/media state, not cosmetically re-enabled.

## Additional implementation guardrails

- Do not change the existing `pulse_media.kind` check to add `live`; uploaded files and live sessions have different lifecycles and storage/retention semantics.
- The existing PULSE likes/comments/views should not be blindly reused as LIVE chat/viewer presence. A stream chat message is not a durable comment on an uploaded media item.
- No schema changes, Edge Function deployments, SDK dependency upgrades, or production provider activation have been made as part of this architecture decision.


## Implemented in the draft branch (not deployed)

The first control-plane slice is now present in this branch:

- `supabase/migrations/20261201000000_pulse_live_core.sql`
  - Dedicated stream and chat tables, lifecycle constraints and indexes.
  - One active/created stream per host enforced by a partial unique index.
  - RLS visibility for public, followers, friends and private streams, including bilateral block checks.
  - Chat writes only through an authenticated, rate-limited RPC; no direct client table writes.
  - Realtime publication registration for stream metadata and chat.
- `supabase/config.toml` explicitly sets gateway JWT verification: user JWT for control, provider-signature-only for webhook, and cron-secret-only for reconciliation.
- `supabase/migrations/20261201000000_pulse_live_core.sql` also installs a stream `updated_at` trigger so server-side lifecycle updates keep timestamps accurate.
- `supabase/functions/pulse-live-control/index.ts`
  - Validates the Supabase user JWT.
  - Creates streams, starts/ends rooms and issues short-lived host/viewer grants.
  - Enforces host ownership, one active stream and a conservative stream-creation rate limit.
  - Uses the caller's RLS-scoped read for viewer authorization; the service-role client is not used to decide whether a viewer may join.
- `supabase/functions/pulse-live-webhook/index.ts`
  - Verifies LiveKit webhook signatures.
  - Tracks host disconnect/reconnect and room completion.
- `supabase/functions/pulse-live-reconcile/index.ts`
  - Internal-secret-protected cleanup for hosts that fail to reconnect within three minutes and abandoned draft streams.
  - Must be scheduled only after a secure scheduler/secret is configured.
- `src/services/pulseLiveService.js` and `subscribePulseLiveRealtime`
  - Authenticated client calls for stream lifecycle, chat, stream discovery and realtime updates.

### Required server configuration

- Supabase-provided: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- LiveKit: `LIVEKIT_API_URL` (HTTPS endpoint for server APIs), `LIVEKIT_WS_URL` (WSS endpoint returned to clients), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
- Scheduler only: `PULSE_LIVE_CRON_SECRET`.

Function JWT settings:
- `pulse-live-control`: `verify_jwt = true` (also validates the user with Auth).
- `pulse-live-webhook`: `verify_jwt = false`; LiveKit signature verification is mandatory in the handler.
- `pulse-live-reconcile`: `verify_jwt = false`; a dedicated high-entropy bearer secret is mandatory in the handler.

Do not reuse the WSS client URL for `RoomServiceClient`: its server API constructor expects an HTTPS host. The app client receives the WSS URL separately.

### Not yet done

- The migration has not been applied to the production Supabase project.
- No Edge Function has been deployed and no secrets have been configured.
- No LiveKit project or VM has been created; no paid plan or infrastructure has been activated.
- The LIVE page now loads the authenticated, RLS-filtered stream list and stream chat from Supabase, subscribes to per-stream Realtime updates, and no longer renders hard-coded demo streams, people, viewer counts or chat. The actual LiveKit media adapter, host publishing and viewer playback are still outstanding.
- The JavaScript SDK must pass physical-device tests in the Capacitor WebView before deciding whether a native iOS/Android bridge is required.
- A scheduler must be configured for the reconciliation function before relying on automatic stale-session cleanup.
- Automated SQL, Edge Function and device tests have not yet run; this branch remains a draft.

LiveKit's server SDK documents the HTTPS endpoint requirement for `RoomServiceClient`, while client rooms connect over a WebSocket URL. Self-hosting also requires a public domain, trusted TLS, reachable UDP media ports and optionally TURN/TLS; it is not infrastructure-free. See the official deployment and firewall guides.


### Security review update (2026-12-02)

- Hardened both SECURITY DEFINER functions in the migration with an explicit `search_path = pg_catalog, public, pg_temp`; the timestamp trigger function already uses `pg_catalog, public`.
- Confirmed the current Supabase schema contract in a read-only inspection: `friendships(user_id, friend_id)`, `follows(follower_id, following_id)`, and `blocks(blocker_id, blocked_id)` exist with the expected UUID columns. This supports the relationship and bilateral-block predicates in the migration.
- The read-only inspection did not apply this migration, create tables, change policies, or access user content.
- Keep explicit function privilege revokes and authenticated-only grants; verify `anon` cannot execute either function after migration in a disposable test database before production approval.
- Official Supabase RLS guidance was checked during review. New tables remain RLS-enabled and client write privileges remain revoked.


### LIVE page data integration (2026-12-02)

- `LivePage` receives the authenticated session from the app shell and reads only streams visible under the caller's RLS policies.
- The selected stream's chat history is loaded from `pulse_live_chat_messages`; sending goes through the rate-limited `send_pulse_live_chat_message` RPC.
- Per-stream Realtime updates refresh the chat and active-stream list. The UI has explicit loading, empty, authentication and error states.
- Removed hard-coded LIVE demo chat, fake online/viewer/people counts, fake locations, sample authors and fake nearby events from this page.
- Until the browser media SDK is integrated and tested, the player explicitly reports that the video transport is not connected. It does not pretend to play a stream.


### Browser media adapter foundation (2026-12-02)

- Pins `livekit-client@2.25.0` exactly. This release is intentionally selected instead of the newer 2.26 line while the SDK's API transition is reviewed.
- The SDK is loaded with a dynamic import from the LIVE setup route; it is not imported into the initial application bundle.
- `src/services/pulseLiveMediaAdapter.js` provides browser capability checks, camera/microphone preflight, host/viewer room connection, host track publishing, remote track callbacks, reconnect/audio state callbacks, audio playback activation, camera/microphone toggles and cleanup.
- Camera/microphone capture is requested only when `createPulseLiveLocalTracks()` is called from an explicit user action. The LIVE setup page preloads the SDK before that action to reduce permission-prompt timing risk.
- The adapter is wired to the creator start/stop controls and viewer player in PR #11. No real media session has been started or tested on physical devices.

## Client hardening and no-cost test planning (2026-12-02)

- Fixed the creator screen's unmount cleanup so an access-token refresh does not accidentally disconnect and end an active stream. Cleanup reads the latest session from a ref and runs only when the screen unmounts.
- Mapped LiveKit's audio-playback status event to the existing connected/publishing UI state so it does not incorrectly display a connection/loading state.
- Hardened the chat SECURITY DEFINER RPC with an explicit `pg_catalog, public, pg_temp` search path, matching the other LIVE security-definer function.
- Added `docs/testing/PULSE_LIVE_FREE_TEST_ENVIRONMENT.md` for an isolated LiveKit Cloud Build smoke-test project. No account or project has been created and no credentials have been configured.

## Client implementation progress (2026-12-02)

The draft client branch now wires the creator and viewer journeys to the provider adapter:

- Creator preflight obtains local audio/video tracks only after an explicit camera-check or start action.
- Creator start calls the authenticated control plane, connects to the assigned LiveKit room and publishes the preflight tracks.
- Camera and microphone controls call the room's local participant controls; stop disconnects the room and ends the durable stream.
- Viewer join obtains a caller-scoped token, connects in viewer mode, subscribes to remote tracks and attaches audio/video elements to the player.
- Audio playback is user-activated where browser autoplay policy requires it.
- A created-but-not-started stream can be cancelled by its owner; this avoids leaving an active draft when provider startup fails.

This is not yet a production-ready live service. Provider credentials, a reachable LiveKit SFU, deployed Edge Functions, database migration, secrets, real media sessions and physical iOS/Android tests remain outstanding. Do not merge or enable the feature on production until the full test plan is completed.
