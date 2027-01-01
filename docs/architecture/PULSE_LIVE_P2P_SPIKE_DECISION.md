# PULSE LIVE WebRTC P2P Spike — Architecture Decision

Status: isolated WebRTC media and private signaling adapters with unit tests are committed to the integration branch. GitHub Actions has successfully executed the P2P unit tests and production build. The private channel is not usable until the DEV RLS/admission migration and private-channel project setting are configured. No runtime integration, database migration, secret, or deployment has been changed.

## Goal

Evaluate a zero-additional-provider-cost, one-host/one-viewer WebRTC experiment for YATUT-DEV. This is a connectivity spike, not a replacement for production-scale live streaming.

## Current implementation

- `pulse_live_streams` is the durable control-plane record.
- `pulse-live-control` owns create/start/join/end and issues LiveKit credentials.
- `pulseLiveMediaAdapter.js` owns local tracks and LiveKit Room connections.
- `realtimeService.js` is a custom Phoenix WebSocket client. Its current channel join config sets `private: false`; it must not be reused for private LIVE signaling without an explicit private-channel mode and matching Realtime RLS policies.
- The current LIVE migration constrains `provider = 'livekit'`. A P2P spike must not silently write P2P sessions into that schema.

## Decision

Do not replace LiveKit or change the existing LIVE provider column yet. Build a separate, opt-in DEV-only spike after its authorization model is approved.

Supabase Realtime Broadcast may carry only signaling messages:
- SDP offer / answer
- ICE candidates
- bounded connection state events

Audio/video media must travel peer-to-peer using RTCPeerConnection, never through Supabase Broadcast.

## Security requirements before implementation

1. Use a private Realtime channel per stream, with a non-guessable topic derived from the stream UUID.
2. Require authenticated JWTs and explicit RLS policies on the existing `realtime.messages` table. Do not create/alter objects in the locked `realtime` schema.
3. Authorize both channel read and broadcast insert against a durable server-controlled participant record; do not trust a user-supplied stream ID or a client-side audience selection.
4. The participant admission operation must be atomic and enforce exactly one viewer for this spike. Presence alone is not a lock and is vulnerable to concurrent joins.
5. Re-check stream visibility, status, blocks, friendship/follow relationship and host ownership at admission. Existing PULSE LIVE visibility helper can be reused only after verifying it is in the DEV schema and callable with the intended grants.
6. Realtime RLS authorization is cached for the lifetime of a connection. Removing a friendship/block or revoking a participant does not instantly revoke an already joined channel. The spike must explicitly terminate/expire the participant connection and keep JWT lifetime bounded; this limitation must be documented in the UX.
7. Never broadcast access tokens, service-role keys, or other secrets.
8. Validate every signal message shape and size; cap ICE candidate count and message rate; ignore malformed or stale negotiation messages.
9. Use STUN for initial connectivity testing. TURN is likely required for reliable cross-carrier/mobile NAT traversal; do not claim global connectivity without testing TURN availability. No TURN provider has been selected or approved.
10. Add deterministic cleanup on hangup, navigation, tab close, failed negotiation, and ICE disconnect. Use a timeout/lease to recover abandoned participant slots.

## Product / scale constraints

- Hard cap: one host + one viewer.
- No group broadcast, recording, HLS/RTMP, replay, or production audience support.
- Host upload bandwidth and battery use are material constraints.
- If TURN is unavailable, some networks will fail to connect. A failed P2P attempt must show a clear error and must not mark the durable stream as successfully live.
- This spike is not a free scalable livestream architecture. A media relay/SFU is required for larger audiences and more reliable NAT traversal.

## Proposed isolated implementation sequence

1. Add a dedicated `pulseLiveP2PSignalingAdapter.js`; do not modify `pulseLiveMediaAdapter.js` or the existing LIVE UI.
2. Add a DEV-only participant admission/lease table and narrowly scoped RPC, with RLS and unique constraints enforcing one viewer.
3. Add private Realtime read/insert policies tied to the participant lease and stream visibility.
4. Extend the custom Phoenix client only through an explicit private-channel option; default behavior for existing channels must remain unchanged.
5. Add a standalone developer test page or harness, not reachable from the public create flow.
6. Test two browsers/devices on the same LAN, then different networks; record ICE state, connection success, disconnect recovery and resource cleanup.
7. Only after tests, decide whether a user-facing DEV toggle is justified.

## Required tests

- Unauthorized user cannot join, read, or send signals.
- Viewer cannot join a followers/friends/private stream without meeting its access rule.
- A blocked user cannot obtain a participant lease.
- Two simultaneous viewer admissions result in exactly one accepted lease.
- A viewer cannot impersonate the host or send an offer as the host.
- Stale ICE candidates and messages from a previous negotiation are ignored.
- Disconnect, navigation and lease expiry release the viewer slot.
- Missing STUN/TURN or failed ICE does not leave the stream marked live.
- Existing LiveKit host/viewer flows and existing Realtime chat/presence channels remain unchanged.

## Current Supabase Realtime constraints verified

As of 2027-01-01, Supabase documents private-channel authorization through RLS policies on `realtime.messages`, using `realtime.topic()`, `auth.uid()`, and `realtime.messages.extension`. The channel client must set `private: true`; private access must be enforced in Realtime settings. The `realtime` schema is locked against DDL; policies on `realtime.messages` are supported. Realtime caches authorization for the connection, so revocations do not apply to an already-connected socket until policy refresh / JWT refresh / disconnect.

Free-plan documented limits: 200 concurrent connections, 100 messages/second, 100 channel joins/second, 100 channels per connection, 256 KB broadcast payload. A broadcast fan-out counts deliveries to recipients as events. These are service limits, not a guarantee of suitable media transport or a monthly 2-million-message allowance.

## Explicitly out of scope

- Any change to Production Supabase, `main`, Production Vercel, or the public live site.
- Applying a DEV migration, deploying Edge Functions, setting secrets, enabling TURN, or enabling a user-facing feature.
- Paid plans, paid TURN services, or any operation that can incur charges.
- Removing or replacing LiveKit code.


## Implementation checkpoint (2027-01-01)

Committed on `integration/yatut-all-changes`:
- `src/services/pulseLiveP2PMediaAdapter.js`: isolated RTCPeerConnection adapter; host offer / viewer answer; trickled ICE; bounded pending ICE queue; stale negotiation filtering; disconnect grace timeout; deterministic close; injected signaling transport.
- `src/services/realtimeService.js`: opt-in `privateChannel` join flag (default remains `false` for all existing channels) and dedicated `subscribePulseLiveP2PSignaling` topic handler.
- `src/services/pulseLiveP2PSignalingAdapter.js`: isolated private signaling transport; claims the server-issued participant lease before joining; renews it every 30 seconds; releases it on cleanup; waits for channel authorization before sending; rejects failed/timed-out subscriptions; validates message size; cleans up pending subscriptions.
- `tests/pulseLiveP2PMediaAdapter.test.js`: Node test cases for invalid roles, host offer/cleanup, and viewer answer handling.
- `tests/pulseLiveP2PSignalingAdapter.test.js`: Node test cases for pre-authorization send blocking, signal delivery, oversized payload rejection, and cancellation cleanup.
- `supabase/migrations/20270101000000_pulse_live_p2p_private_signaling.sql`: review draft for a 1-host/1-viewer lease, private channel RLS, and claim/release RPCs. It is committed but NOT applied to YATUT-DEV or Production.

The adapter deliberately has no built-in Supabase transport and is not imported by the existing LIVE UI. It uses a public STUN server only as a best-effort default; no TURN server is configured. It does not authenticate a participant, enforce the one-viewer lease, or authorize channel membership. It must remain unused until a private signaling transport and server-side admission/lease mechanism are implemented and tested.

Verification status (2027-01-01): GitHub Actions run `PULSE LIVE Client Build` passed `node --test tests/pulseLiveP2PMediaAdapter.test.js tests/pulseLiveP2PSignalingAdapter.test.js` and `npm run build` on commit `28c7a34ff6d37654137c08d1d6212ea5b0ed55ff`. The general `YATUT Build Check` also passed on earlier P2P commits. The repository-wide Quality Gates workflow still fails at its changed-files ESLint step with 48 errors / 54 warnings in existing project files; no P2P-specific lint errors were reported. Tests use mocked WebRTC and Realtime transports; they do not establish real device-to-device connectivity. The DEV database currently has no policies on `realtime.messages`. The migration draft creates 90-second participant leases; the client claims them before joining, renews every 30 seconds, and releases on cleanup. Supabase caches Realtime authorization for the socket lifetime, so a malicious client may retain an already-authorized channel until JWT refresh/expiry; this limitation must be considered before any production use. The DEV project must also have public Realtime access disabled. The migration is review-only and has not been applied. No deployment or end-to-end device test has been performed.
