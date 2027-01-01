# PULSE LIVE — Verification and Release Test Plan

Status: client integration implemented in draft; physical-device tests not yet executed
Last updated: 2026-12-02

This document is the acceptance checklist for the first real PULSE LIVE release. A green web build or a successful Deno type-check is not evidence that camera capture, WebRTC media, native permissions, or real-time playback works on mobile.

## 1. Build and dependency integrity

- [ ] Pin the reviewed `livekit-client` version.
- [ ] Regenerate `package-lock.json` using Node 22 / npm 10 and commit both manifest and lockfile in the same change.
- [ ] Confirm `npm ci` succeeds from a clean checkout.
- [ ] Confirm `npm run build` succeeds.
- [ ] Confirm ESLint passes for all changed frontend files.
- [ ] Confirm all three Deno Edge Functions pass `deno check`.
- [ ] Add automated tests for payload validation, lifecycle transitions, visibility authorization, token grants and reconnect behavior.
- [ ] Verify no service-role key, LiveKit API secret, cron secret or provider token is present in browser bundles, source maps, logs or Git history.

## 2. Physical-device compatibility

Required first devices:
- Android: Google Pixel 9 Pro, current supported Android version.
- iOS: a physical iPhone on a supported iOS version.

For each device, record OS version, app build/commit, browser/WebView version, network type, test date and result.

- [ ] Camera permission prompt appears only when the user starts camera preview.
- [ ] Microphone permission prompt appears only when required.
- [ ] Denied permission produces an actionable explanation and does not crash the page.
- [ ] Permanently denied permission offers a route to system settings.
- [ ] Front/rear camera selection works where supported.
- [ ] Camera preview starts promptly and is released when leaving the screen.
- [ ] Microphone input is captured and the local audio level is observable.
- [ ] Repeated enter/exit does not leave the camera indicator active or leak media tracks.
- [ ] Screen rotation/orientation changes do not break preview or playback.
- [ ] App background/foreground transitions have an explicit, tested behavior.
- [ ] Incoming phone call, Siri/assistant, alarms and audio-focus interruptions recover safely.
- [ ] Bluetooth headset connect/disconnect and audio route changes are tested.
- [ ] Speaker/earpiece routing and mute/unmute are tested.
- [ ] Low-power mode and thermal throttling do not create a fatal UI state.
- [ ] WebView does not silently lose media capture after app resume.

If WebView capture or audio routing is unreliable on either platform, stop the rollout and implement a thin native LiveKit bridge behind the same app-level media interface. Do not ship a platform-specific workaround without repeating the full test set.

## 3. Creator workflow

- [ ] Unauthenticated users cannot create a stream.
- [ ] Title is required, trimmed, and limited to 120 characters.
- [ ] Description is trimmed and limited to 2,000 characters.
- [ ] Audience options map exactly to backend visibility values.
- [ ] A host cannot create a second active/draft stream.
- [ ] Concurrent create requests cannot bypass the one-active-stream constraint.
- [ ] Creation rate limit is enforced server-side.
- [ ] Camera and microphone preflight preview is verified before starting.
- [ ] Host can mute/unmute microphone and enable/disable camera.
- [ ] Host receives a clear preflight error when permission, device, network or provider configuration is unavailable.
- [ ] Start is idempotent under double tap, timeout and retry.
- [ ] Host receives publish permission; no viewer receives publish permission.
- [ ] The LIVE status is shown only after the backend and SFU are ready.
- [ ] Host can end the stream; media tracks and room are released.
- [ ] A failed start can be retried without creating duplicate rooms or stream rows.
- [ ] Leaving the creator screen during setup has a defined draft cancellation/cleanup behavior.

## 4. Viewer workflow

- [ ] Only authenticated users can join.
- [ ] Public streams are discoverable to authenticated users.
- [ ] Followers-only streams require a current follow relationship.
- [ ] Friends-only streams require the canonical friendship relationship.
- [ ] Private streams are visible only to the host.
- [ ] A block in either direction prevents discovery, joining and chat.
- [ ] Direct-link access cannot bypass RLS or Edge Function authorization.
- [ ] Viewer token has subscribe permission and no publish/data-publish permission.
- [ ] Viewer receives video and audio after successful join.
- [ ] Playback controls work: mute/unmute, audio output where supported, leave.
- [ ] Empty, ended, failed, unavailable and permission-denied states are distinct.
- [ ] A viewer joining after the stream has ended cannot obtain a valid room token.
- [ ] LIVE page loads streams through the authenticated RLS-filtered query; no fabricated viewer count, demo host, mock chat, sample location or demo LIVE card is displayed as real.
- [ ] Stream chat history is loaded from Supabase; sending uses the rate-limited RPC and Realtime updates do not duplicate messages.
- [ ] Empty, loading, unauthenticated and query-error states are distinguishable; the player shows connecting, reconnecting, waiting-for-first-track and failure states accurately.

## 5. Chat and moderation

- [ ] Chat history is loaded only for a stream the user can view.
- [ ] New messages appear through Supabase Realtime without duplicating the sender's optimistic message.
- [ ] Message length is limited to 1–1,000 characters server-side.
- [ ] Rate limit of 5 messages per 10 seconds per user is enforced across streams.
- [ ] Hidden/removed messages are not returned to viewers.
- [ ] Chat errors (offline, rate-limited, ended stream) are visible and recoverable.
- [ ] Blocked users cannot send messages to or view the blocked party's stream.
- [ ] Report, mute and moderator controls are implemented before broad public launch.

## 6. Lifecycle, reconnect and cleanup

- [ ] Host reconnects to the existing room after a short network interruption.
- [ ] If the SFU room disappeared while the DB row remains live, host start recreates the room safely.
- [ ] Reconnect does not clear the disconnect timer until the signed host-joined webhook is received.
- [ ] A stale participant-left webhook cannot mark a reconnected host as disconnected.
- [ ] Host disconnect grace period is tested at boundary conditions (just under/over 3 minutes).
- [ ] Room-finished webhook ends the DB stream idempotently.
- [ ] Duplicate/out-of-order webhook deliveries do not reopen or corrupt lifecycle state.
- [ ] Reconciliation marks abandoned created streams failed after 30 minutes.
- [ ] Reconciliation ends streams whose host has not reconnected after the grace period.
- [ ] A host start with no successful SFU join is treated as a pending connection and expires after the 3-minute grace period.
- [ ] Before ending a stream with an expired disconnect timestamp, reconciliation checks the current LiveKit participant list and preserves a host that is already connected.
- [ ] Reconciliation uses a compare-and-set on the observed disconnect timestamp so a newer join/leave webhook is not overwritten by stale cleanup.
- [ ] Provider room deletion failures are retried/observable and do not reopen ended streams.
- [ ] Reconciliation scheduler is authenticated with a high-entropy secret and has monitoring.
- [ ] Token expiry and renewal are tested for streams lasting longer than one hour.

## 7. Network and performance matrix

Test at minimum:
- [ ] Stable Wi-Fi.
- [ ] Stable 4G/5G.
- [ ] Weak cellular signal / constrained bandwidth.
- [ ] High latency and packet loss.
- [ ] Wi-Fi to cellular handoff and back.
- [ ] Temporary complete network loss and recovery.
- [ ] Host uplink degradation while several viewers are connected.
- [ ] Viewer downlink degradation and adaptive quality behavior.
- [ ] 1, 5, 20 and target-launch concurrent viewers.
- [ ] Battery and thermal impact during a 30-minute and 60-minute stream.

Record time-to-preview, time-to-live, time-to-first-frame, reconnect duration, audio/video continuity, CPU, memory, battery and provider egress.

## 8. Security and data checks

- [ ] RLS is enabled on every new exposed table.
- [ ] No direct client insert/update/delete is granted on stream or chat tables.
- [ ] SECURITY DEFINER functions use a fixed safe search_path and minimal grants.
- [ ] Verify `anon` cannot execute `can_view_pulse_live_stream(uuid)` or `send_pulse_live_chat_message(uuid,text)`; authenticated execution is granted only where required.
- [ ] Verify every SECURITY DEFINER function search_path starts with `pg_catalog` and includes only required schemas.
- [ ] User identity is always derived from the validated Supabase JWT, never request JSON.
- [ ] Host ownership is checked server-side for start/end.
- [ ] Viewer authorization is checked using the caller's RLS-scoped session.
- [ ] Friend-request acceptance rejects a missing auth context and rejects any caller other than the request recipient.
- [ ] API secrets remain in Edge Function secrets only.
- [ ] Webhook signature is verified against the exact raw request body.
- [ ] Cron endpoint rejects missing/incorrect secrets.
- [ ] Logs do not include JWTs, provider tokens, private descriptions or chat bodies unnecessarily.
- [ ] Privacy, retention, abuse reporting and moderation rules are documented before public launch.

## 9. Cost and operational guardrails

- [ ] Confirm selected LiveKit deployment mode and region. For the first isolated smoke test, follow [PULSE LIVE no-cost test environment](./PULSE_LIVE_FREE_TEST_ENVIRONMENT.md).
- [ ] Estimate expected concurrent streams, viewers, average bitrate, duration and egress.
- [ ] Configure hard quotas and alert thresholds before production traffic.
- [ ] Confirm free-tier caps and what happens when limits are reached. Current LiveKit Cloud Build caps are hard limits; stop before exhausting them and re-check the official quota page.
- [ ] Disable recording/egress/transcoding by default until storage, retention, consent and cost are approved.
- [ ] No paid plan, VM, TURN service, domain, production secret or production deployment is activated without explicit owner approval.
- [ ] Establish an emergency stop/disable switch for new LIVE sessions.

## 10. Release gates

PULSE LIVE is not ready for production until all are true:

1. Clean install, build, lint and automated security/lifecycle tests pass.
2. SQL migration is reviewed against the current production schema and applied only through a controlled approval.
3. Edge Functions and secrets are deployed/configured with least privilege.
4. Physical iPhone and Pixel tests pass for creator and viewer flows.
5. Visibility, block, host/viewer permissions and direct-link authorization tests pass.
6. Reconnect, webhook, token expiry and reconciliation tests pass.
7. No demo LIVE data is visible in production UI.
8. Hosting mode, cost limits, moderation and rollback plan are approved.
9. A preview deployment is tested before any production promotion.

## 10. Client integration status (2026-12-02)

Implemented in the draft client SDK PR; this is code status, not device-test evidence:

- Creator setup is wired to create a durable stream row, request camera/microphone tracks from an explicit user action, obtain a host token, connect to the SFU and publish local tracks.
- A separate camera/microphone preflight action lets the creator verify local capture before creating the stream.
- Creator controls expose camera and microphone enable/disable and explicit end-stream behavior.
- Viewer flow requests a viewer token, joins the room as subscribe-only, attaches incoming audio/video tracks and offers an explicit audio-start action for autoplay-restricted browsers.
- Connection state, reconnect state, media errors and the waiting-for-first-track state are represented in the UI.
- If host connection fails after stream creation, the client requests cleanup. The control function can also cancel a stream that is still in the `created` state.
- The LiveKit SDK remains lazy-loaded and exactly pinned at `2.25.0`.

Still not verified / not enabled for production:

- No LiveKit server or Cloud project has been configured; no API credentials or Edge Function secrets have been added.
- No real host/viewer session has been started.
- Physical iPhone and Google Pixel 9 Pro tests are still required. Browser build success cannot validate native WebView media capture, audio routing, interruptions or reconnect behavior.
- The full acceptance checklist above remains open until the provider is configured in an approved environment and every relevant test is recorded.
