# ЯТУТ — UI/UX audit, phase 1

Date: 2026-12-03
Scope: source-code review of `main`; no production runtime or physical-device inspection was performed.

## Verified findings

### P0 — protect existing behavior during visual refactoring
- The frontend has a large legacy stylesheet (`src/App.css`, approximately 406 KB) and a substantial mobile override (`src/mobile-app-hotfix.css`, approximately 88 KB).
- `src/main.jsx` imports many sequential feature-specific style layers. The cascade is therefore part of the current UI behavior; deleting or consolidating styles without visual regression evidence is unsafe.
- Action: preserve existing styles while adding isolated, reviewable fixes. Consolidation requires screenshot baselines for all major routes and both themes.

### P1 — keyboard and motion accessibility
- The base stylesheet resets outlines on controls, so keyboard focus must be restored explicitly at the final cascade layer.
- Added `src/styles/accessibility-foundation-v1.css` to restore a high-visibility `:focus-visible` indicator, respect `prefers-reduced-motion`, and provide a forced-colors focus treatment.
- Existing motion and visual foundation files also contain reduced-motion rules. The new layer intentionally provides a final global safeguard rather than removing existing behavior.

### P1 — mobile layout guardrails already present
- `src/styles/visual-foundation-v5.css` already defines a 44px minimum touch token and applies it to selected high-frequency controls.
- It also accounts for the bottom safe area and constrains horizontal overflow.
- `src/mobile-app-hotfix.css` sets 16px form-control text on mobile, which helps avoid iOS Safari input zoom.
- Action: do not add blanket minimum sizes to every link or button; that could distort dense navigation and inline actions. Audit remaining high-frequency controls by screen capture.

### P2 — design-system governance
- `src/styles/tokens.css` contains brand, semantic, surface, typography, spacing, radius, motion, layout and z-index tokens.
- Action: future component changes should consume these tokens instead of introducing new one-off values. Migrate legacy values incrementally, with screenshots and route-level checks.

## Required visual regression matrix

Capture the same viewport and state before/after each visual change:

| Area | Mobile | Desktop | Light | Dark |
|---|---:|---:|---:|---:|
| App shell and navigation | Required | Required | Required | Required |
| Feed and post composer | Required | Required | Required | Required |
| Profile and friends | Required | Required | Required | Required |
| Messenger and keyboard | Required | Required | Required | Required |
| PULSE browse/create | Required | Required | Required | Required |
| Communities and events | Required | Required | Required | Required |
| Settings, dialogs and forms | Required | Required | Required | Required |

## Manual accessibility checks

- Keyboard-only: every actionable control can receive focus and the focus indicator is visible.
- Reduced motion: enable the OS reduced-motion setting and confirm non-essential transitions/animations are suppressed.
- Contrast: verify text, icon, border and focus-indicator contrast in both themes.
- Zoom/reflow: verify at 200% zoom and narrow viewport widths without horizontal page scrolling.
- Touch: verify key actions have usable hit areas and are not crowded by adjacent controls.
- Forms: verify every input has a programmatic label, errors are announced, and disabled/loading states are distinguishable.
- Dialogs: verify focus enters the dialog, remains contained while open, and returns to the trigger on close.

## App shell review — 2026-12-03

- The top bar source places the ЯТУТ brand first, search immediately after it, and account/actions at the right. On narrow screens the desktop search control is hidden; mobile search affordance is handled separately in the responsive header.
- The mobile navigation preserves its existing item order and container geometry.
- The prior active navigation treatment applied a per-item pseudo-element pill, subtle shadow and vertical translation. This conflicted with the approved icon + label only active state.
- Removed the lazy-loaded WebGL/3D navigation decoration from `src/App.jsx`, eliminating that decorative client-side load.
- Added `src/styles/navigation-ux-v1.css` as the final navigation override: active state is color-only; no per-item pill, background, shadow, transform or icon filter. The wet-glass outer container and safe-area placement remain intact.
- This is source-level verification only. A successful Vercel Preview build does not substitute for visual QA on real devices.


- Follow-up: `TopBar` had no mobile search button even though the responsive CSS reserved and displayed `.mobile-search-action`; the desktop search pill is hidden under 767px. Added the missing accessible search button to the header actions, routing to the existing `search` page. Existing CSS supplies the mobile-only visibility and compact touch target.
- Source inspection confirms the search page has a dedicated mobile layout and a full-width search field. Device-level fit and tap testing remain outstanding.


## Feed composer accessibility pass — 2026-12-03

- Source review found that the post text area and several contextual inputs relied on placeholders without programmatic names.
- Added explicit accessible names to the post body, location, poll question, each poll option, photo/video file inputs, and media-removal control.
- Existing visual labels and interaction behavior were preserved; no feed data flow or publishing logic was changed.
- This is a source-level accessibility improvement. Screen-reader and keyboard verification still need manual testing.

## Validation status

- Vercel Preview reported success for PR #12 head `96398c50d03ce0ecf16b8b93d9eb51faf1b47d41`.
- No screenshot comparison or physical iOS/Android testing has been completed.
- No production deployment, database migration, merge, or paid service was used.

## Next implementation sequence

1. Obtain visual baselines for app shell, feed, profile, messenger and PULSE in mobile/desktop and light/dark modes.
2. Fix the highest-impact layout inconsistencies one route at a time.
3. Audit form labels, error announcements, dialog focus management and touch targets.
4. Consolidate duplicated CSS only after route-level regression checks pass.


## Feed post and comment accessibility pass — 2026-12-03

- Added an explicit accessible region name for the comments section and a contextual accessible name for the comment composer, including reply-to-author state.
- Added an accessible name to the comment send control so its arrow-only visual treatment is announced as an action.
- Poll option controls now expose their selected state with `aria-pressed`.
- Like and save actions now expose their toggled state with `aria-pressed`; the comment action exposes its expanded/collapsed state and a matching accessible name.
- Existing visual treatment, labels, and feed interaction handlers were preserved. No backend, data model, or publication behavior was changed.
- Comment and reply reaction controls now expose their pressed/unpressed state; reply groups have a contextual accessible name.
- Verification is limited to source inspection. Keyboard and screen-reader testing remain outstanding.


## Messenger call controls accessibility pass — 2026-12-03

- Audio call controls now announce the microphone's current action (enable/disable) and expose its active state.
- Video call controls now announce the camera's current action (enable/disable) and expose its active state.
- The call-end control now has an explicit accessible name.
- Existing icons, visual layout, and call handlers were preserved. No call signaling or media behavior was changed.
- Source-level verification only; keyboard and screen-reader testing on iOS/Android remain outstanding.

## Friends search accessibility pass (2026-12-03)
- Added an explicit accessible name to the people-search field in the Friends toolbar; it no longer relies on placeholder text as its only programmatic name.
- Preserved the existing visual layout, search state, and filtering behavior.
- Source-level review only; keyboard, screen-reader, and physical-device verification remain pending.

## PULSE creator profile reliability and accessibility pass (2026-12-03)
- Real creator profile loading now exposes an accessible polite status while data is loading.
- A failed or empty backend profile response no longer silently falls back to a demo creator; the page presents an explicit error and a retry action.
- Retry re-runs the profile, media, and social-state load through the existing effect; the existing Realtime refresh path remains intact.
- Creator profile section navigation now has an accessible landmark name and exposes the selected section with `aria-pressed`.
- Added visual treatment and keyboard focus styling for the retry action without changing the established creator-profile layout.
- Source-level review only. Network-failure/retry behavior, keyboard navigation, screen-reader output, and iOS/Android rendering still require Preview and device verification.

## Friends directory failure recovery pass (2026-12-03)
- Authenticated friends-directory refresh failures are now surfaced as an accessible alert instead of only being written to the console.
- Added a retry action that re-runs the existing profile/relationship/follow-graph refresh effect.
- Successful refresh clears the error; existing Realtime and periodic refresh behavior is retained.
- No demo people are injected into the authenticated backend list.
- Source-level review only; offline behavior, retry recovery, keyboard and screen-reader checks remain pending Preview/device verification.

## Messenger chat-list failure recovery pass (2026-12-03)
- Authenticated and local chat-list load failures now produce an explicit accessible error state instead of silently appearing as an empty inbox.
- Added a retry action that re-runs the existing initial chat load; successful load clears the prior error.
- The loading indicator is now announced as a polite status. Existing chat ordering, Realtime refresh, demo-chat cleanup, and message behavior were left unchanged.
- Source-level review only; simulated network failure/recovery, keyboard and screen-reader checks, and iOS/Android rendering remain pending Preview/device verification.

## Messenger composer accessibility pass (2026-12-03)
- Added a programmatic name to the message textarea, with distinct wording when editing an existing message; the placeholder is no longer its only accessible name.
- Preserved the existing Enter-to-send / Shift+Enter-for-new-line behavior and the current auto-growing composer.
- Source-level review confirms the mobile composer already has a bounded multi-line height and a keyboard-open positioning layer; the precise keyboard gap still requires real iOS/Android viewport testing and was not changed without visual evidence.
- Screen-reader, keyboard, and physical-device verification remain outstanding.

## Messenger conversation loading recovery pass (2026-12-03)
- A failed initial message-history request now displays an accessible error state with a retry action instead of silently presenting a blank conversation.
- Retry re-runs the active conversation's existing history load.
- Previous conversation messages are cleared as soon as a different thread begins loading, preventing stale content from remaining visible during the transition.
- Existing message ordering, de-duplication, read receipts, and Realtime refresh logic were not intentionally changed.
- Source-level review only. Build, simulated backend failure/recovery, multi-account/thread switching, screen-reader, and device tests remain outstanding.

## Messenger conversation loading and empty states (2026-12-03)
- Added a polite, screen-reader-announced loading state while message history is being fetched.
- Added an explicit first-message empty state after a successful request returns no messages; it is not shown during loading or on a failed request.
- Existing error/retry state takes precedence, and the message list is rendered only after a successful load.
- Source-level review only; build, loading transition, empty-thread, and device verification remain pending.

## Notifications keyboard-accessibility pass (2026-12-03)
- Notification titles are now explicit keyboard-operable buttons; users no longer need to click a non-interactive article container to open a notification.
- The surrounding notification card retains its existing pointer interaction, while the title action stops propagation to avoid duplicate activation.
- Filter navigation has an accessible landmark name, and each filter exposes its selected state with `aria-pressed`.
- Preserved notification card layout and mobile title sizing.
- Source-level review only; keyboard traversal, screen-reader announcements, focus visibility, and mobile visual regression remain pending Preview/device verification.
- Notification overflow controls now expose their expanded/collapsed state; empty notification results are announced as a polite status.

## Profile tab accessibility pass (2026-12-03)
- Both the standard profile page and unified profile page now label their tab-navigation landmarks in Ukrainian.
- Active profile sections expose their selected state with `aria-pressed`, while existing tab labels, handlers, and visual classes remain unchanged.
- Source-level review only; keyboard traversal, screen-reader announcement, and responsive visual checks remain pending Preview/device verification.


## Notification card keyboard operation (2026-12-03)
- The notification card itself previously opened only through pointer activation; its title button was keyboard-accessible, but the remainder of the card was not.
- Added a focusable card-level action with a contextual accessible name and Enter/Space activation.
- Keyboard activation is limited to events originating on the card itself, so nested action buttons keep their own behavior and are not triggered twice.
- Existing pointer behavior, notification actions, and card layout are preserved. Keyboard/screen-reader and device verification remain pending.


## Profile editor dialog semantics (2026-12-03)
- The profile editor overlay previously had no dialog role, modal semantics, or programmatic title association.
- Added `role="dialog"`, `aria-modal="true"`, and an `aria-labelledby` link to its visible heading.
- Existing labels wrapping the editor inputs were retained; no visual layout or save/cancel behavior was changed.
- Focus trapping, initial focus, focus return, Escape handling, and screen-reader/device behavior remain to be verified and are not claimed as complete.


## Profile editor keyboard focus management (2026-12-03)
- Added initial focus to the first available control when the profile editor opens.
- Added Tab/Shift+Tab focus containment within the dialog, including recovery when focus moves outside it.
- Escape closes the editor through the existing cancel path; closing restores focus to the Edit Profile trigger.
- Focusable controls exclude disabled elements. Existing form values, save/cancel actions, and styling are unchanged.
- Automated build and manual keyboard/screen-reader/device verification are still pending; browser focus behavior must be checked in Preview before considering this complete.


## Event and community creation forms (2026-12-03)
- Event creation dialog now exposes modal semantics and a programmatic title association.
- Event submission failures are shown inline as an assertive alert instead of a blocking browser alert. The event creator keeps the entered draft available for retry; the parent now propagates the failure to the dialog.
- Community creation dialog now exposes modal semantics, a title association, required title/address fields, accessible names for image inputs, and pressed states for public/private privacy choices.
- Community submission is guarded against repeated clicks and shows a localized inline error with a submitting label/state.
- A community that has been persisted is not created a second time if its separate chat setup fails. The UI reports that partial outcome instead of inviting a duplicate retry.
- These are source-level changes. Build/CI, visual regression, keyboard/screen-reader behavior, and real iOS/Android interaction remain to be verified.


## Event and community dialog keyboard interaction (2026-12-03)
- Both create dialogs now receive focus on their first usable form control when mounted.
- Tab and Shift+Tab are contained within each dialog; focus is recovered to the first/last control if it escapes the dialog.
- Escape closes the dialog and unmount cleanup restores focus to the element that opened it.
- While a create request is in progress, Escape and backdrop dismissal are suppressed and the close control is disabled, avoiding an unintentional unmount during persistence.
- Event dialog exposes its submitting state with `aria-busy`; the community dialog already exposes the same state.
- This is source-level implementation only. Automated build, keyboard testing in a browser, screen-reader checks, and real iOS/Android behavior are still pending.


- Focusable-element discovery explicitly excludes hidden file inputs, so camera/cover/avatar upload controls do not receive programmatic focus while visually hidden.
- The Escape handler reads the latest submit state through a ref; backdrop dismissal and the close control are also suppressed during submission. The close callback is held in a ref so the one-time focus listener remains stable across parent renders.

- Event title and date now carry native `required` semantics and programmatic required-state exposure; the hidden cover input has an accessible name.


## Mobile create-dialog keyboard viewport pass (2026-12-03)
- The app already publishes the visible viewport height and top offset from the Visual Viewport API, and marks the document when the software keyboard is open.
- Event and community creation dialogs now use those values on narrow screens so their backdrop and scrollable dialog stay within the visible area rather than the layout viewport behind the keyboard.
- Inputs receive scroll margins, and dialog scrolling is contained to avoid unintentionally scrolling the page behind the modal.
- The rule is limited to the keyboard-open state; normal dialog geometry and desktop behavior are unchanged.
- This is source-level implementation only. iOS Safari, Android Chrome/Capacitor keyboard resizing, sticky footer visibility, and focused-field visibility still require physical-device verification.


## Profile editor dialog focus and dismissal pass (2026-12-03)
- The profile editor now keeps programmatic focus inside the modal, in addition to trapping Tab and Shift+Tab.
- Focusable controls exclude hidden elements and controls inside hidden/inert containers.
- Closing the editor restores focus to the element that actually opened it, with the edit button as a fallback if that element no longer exists.
- Clicking the backdrop dismisses the dialog; clicks inside the dialog do not.
- Escape dismissal remains supported. Manual keyboard, screen-reader and mobile touch verification remain outstanding.


## PULSE mock-content cleanup (2026-12-03)
- Removed an unused feed-merging helper and the remaining mock-data fallback used by the PULSE Wave continuation action.
- The action now opens a Wave only when a real backend Wave exists; otherwise it routes to the existing Wave creation flow.
- This prevents a demo recommendation from being opened as though it were a real user publication.
- Source-level change only. Automated build, Vercel Preview, and real account/device checks are still pending.

## PULSE feed error recovery (2026-12-03)
- PULSE feed refresh failures are now retained in component state and shown as an accessible alert instead of being visible only in the developer console.
- Added an explicit retry action that calls the existing feed refresh routine; a failed refresh does not clear previously loaded videos.
- This improves diagnosis during user testing without adding demo data or changing feed ranking/backend behavior.
- Source-level change only. Automated build and browser/device verification remain outstanding.


## PULSE feed error-state consistency fix (2026-12-03)

- When a feed refresh failed and the active category had no previously loaded videos, the page displayed both the retryable error and the normal empty-feed message.
- The normal empty-feed message is now suppressed while the feed error is active. Previously loaded videos remain visible alongside the retry action when available.
- This prevents a network/backend failure from being misrepresented as a genuinely empty feed.
- Source-level verification only; runtime failure/recovery and device checks remain pending.


## Event dialog close control correction (2026-12-03)

- A source review found that the event-create dialog close button's accessible-name and disabled attributes had been placed inside the button body rather than on the button element.
- Moved these attributes into the JSX opening tag. The close control now exposes its intended accessible name and is disabled while submission is in progress; the stray attribute text is no longer rendered as button content.
- Compared the corresponding community dialog close control and found its attributes correctly placed.
- Source inspection only; a runtime render/build check is still required.


## Event and community dialog focus containment hardening (2026-12-03)
- Event and community creation dialogs now recover focus if it moves outside the active modal, matching the profile editor's focus-containment behavior.
- Focusable-element discovery now excludes descendants of `aria-hidden` and `inert` containers and elements with no rendered client rects, avoiding focus targets hidden by CSS or ancestor state.
- Initial focus is selected from the filtered, actually rendered controls; focus return to the previously active element remains in place on close.
- Existing Tab/Shift+Tab wrapping, Escape handling, submission guards, dialog semantics, and form behavior are preserved.
- Source-level change only. Browser keyboard, screen-reader, build, and physical iOS/Android verification remain outstanding.


## Messenger group and forward dialogs accessibility pass (2026-12-03)
- The new-group and forward-message overlays now expose modal dialog semantics and programmatic title associations.
- Added a shared focus-management hook for both dialogs: initial focus honors the existing autofocus field, Tab/Shift+Tab remain inside the dialog, Escape closes it, focus is recovered if moved outside, and closing restores focus to the opener.
- Focus discovery excludes hidden, aria-hidden, inert, and non-rendered elements.
- Added accessible names to icon-only close actions and the forward search field; forward actions identify the destination chat.
- Group member selection exposes its selected state with `aria-pressed`; modal action buttons explicitly use `type="button"`.
- Existing chat creation and message-forwarding handlers were preserved. Source-level verification only; build, keyboard, screen-reader, and iOS/Android runtime checks remain pending.


## Messenger composer follow-up

- Added explicit button types and accessible labels to the chat attachment, emoji, voice-recording, and send controls.
- Added a polite status announcement for chat feedback to assistive technology.
- Reset hidden file-input values after selection so the same file can be selected again after removal or a failed send.
- Existing duplicate-send protection and the 50 MB attachment guard were reviewed and retained. Backend upload/send errors already surface through the chat toast.
- Verification remains source-level only; browser, assistive-technology, and device checks are still pending.


### Voice recorder reliability and accessibility

- Recorder errors now stop active microphone tracks and clear the recording timer immediately, rather than leaving the microphone capture running after an error.
- Microphone startup failures also release any stream acquired before the failure.
- Recording status and error text are announced politely to assistive technology.
- Existing Safari-compatible stop/requestData handling and cancel behavior were retained.
- Source-level review only; real microphone permission, recording, playback and upload flows still require browser/device testing.


### Messenger voice recorder hardening
- Voice recorder encoder errors now attempt to stop an active MediaRecorder before releasing microphone tracks, preventing a recorder from being left active after an error.
- The microphone permission/startup catch now avoids updating component state after unmount.
- The remove-attachment control now declares `type="button"` and an accessible Ukrainian label.
- Verification remains source-level only; browser/device microphone tests and screen-reader checks are pending.


### Messenger message-action accessibility pass
- Message action and reaction triggers now declare button types, accessible Ukrainian names, and expanded/collapsed state.
- Reply, forward, pin/unpin, edit, delete, and quick-reaction controls explicitly declare `type="button"` to prevent accidental form submission.
- Message action popovers are exposed as labelled groups; quick reactions have accessible names.
- Source review also confirmed cloud-chat reactions and pinning currently show an explicit “next module” notice rather than persisting; this is a known feature gap, not silently represented as working.
- Verification remains source-level; keyboard, screen-reader, browser and device checks are pending.


## Messenger cloud-forwarding guard

- Prevented the local-only forwarding path from running when either the source message or destination chat is Supabase-backed.
- The UI now reports that forwarding involving cloud chats is not yet available instead of creating a local-only message that could be mistaken for a persisted cloud send.
- This is a correctness guard, not implementation of cloud forwarding. Cloud-to-cloud forwarding (including media/storage handling and forwarded-message metadata) remains outstanding.
- Validation is source-level only; browser, multi-account, and device verification remain pending.


## Messenger cloud edit/delete confirmation

- Cloud message edit and soft-delete requests now request returned rows and verify that the targeted message was actually updated. A successful HTTP response with no matching row is no longer treated as a successful action.
- Messenger catches these failures, displays a user-facing error, and keeps the message in the local list instead of silently presenting an unconfirmed edit/delete.
- Media object cleanup remains best-effort after the message soft-delete is confirmed; a storage cleanup failure is logged and does not undo the message deletion.
- Validation is source-level only. Supabase RLS behavior, multi-user synchronization, browser interaction, and device checks still require a live Preview and authenticated test accounts.


## Messenger stale-response protection (2026-12-03)

- Conversation history loading now cancels its state updates when the effect is cleaned up, so a slower request for a previously selected chat cannot replace the messages of the newly selected chat.
- Realtime history refreshes now use a monotonically increasing request sequence. If several database events arrive close together, only the newest completed snapshot is applied; an older response cannot overwrite newer message state or trigger a stale read-mark operation.
- Existing message ordering, media URL reuse, de-duplication, and backend read-state mapping are preserved.
- This is a source-level race-condition fix. Multi-account conversation switching, bursty Realtime events, network interruption/reconnect, build, and iOS/Android behavior still require live Preview and device verification.


## Realtime reconnect hardening (2026-12-03)

- Added a 15-second connection-establishment timeout. A WebSocket that remains in CONNECTING is closed so the existing close/retry path can recover instead of leaving the channel stuck indefinitely.
- WebSocket error events now close the affected connection, allowing the close handler to schedule the normal backoff retry.
- A failed Phoenix channel join now closes the connection and enters the retry path instead of reporting an error while leaving the channel unusable.
- Connection timeout cleanup is included in the shared timer cleanup path.
- Validation is source-level only. A live network interruption/recovery test, Supabase Realtime join verification, and browser/device checks remain pending.


## Messenger chat-list recovery and unread-state refresh (2026-12-03)

- When the chat-list Realtime channel reconnects, the client now reloads chat summaries from the backend. Changes that occurred while disconnected are reconciled from the server snapshot instead of relying only on events that may have been missed.
- When the active conversation's Realtime channel reconnects, the client reloads both message history and chat summaries.
- Updates to conversation_members now refresh the chat summary as well as message/read state, so unread counts and last-read metadata are not left stale by that event path.
- Chat-summary refreshes use request sequence guards. A slower earlier response cannot overwrite a newer snapshot.
- Existing 80 ms event coalescing for the chat-list channel is retained.
- Validation is source-level only. Live Supabase event delivery, unread-count RPC behavior, reconnect under real network loss, browser and device testing remain pending.


## Messenger send idempotency and confirmation scope (2026-12-03)

- The fallback lookup used when a POST response does not return a representation is now scoped by both sender and target conversation, in addition to client_message_id.
- Before treating a send as confirmed, the returned row must match the authenticated sender and requested conversation. A row from another conversation cannot be surfaced as a successful send.
- The in-memory retry-attempt cache now prunes expired failed attempts and applies a bounded size policy, preventing abandoned retry fingerprints from accumulating indefinitely during a long session.
- Existing behavior remains: the send attempt retains its client_message_id after an uncertain failure, allowing a retry in the same page session to safely reconcile with a message that may already have reached the database.
- Validation is source-level only. Duplicate-submit behavior, network interruption after server commit, PostgREST conflict resolution, and real Supabase RLS/index behavior require integration testing.


## Retry-safe attachment sends (2026-12-03)

- The composer now creates and retains a client_message_id for a pending cloud send. The identity remains stable when the same text/attachment/reply is retried after a failed or ambiguous request, even if the retry uploads the attachment to a new Storage path.
- Editing the draft text, reply target, attachment object, or attachment kind creates a new pending identity; successful completion clears it.
- If the server confirms an already-created message from an earlier attempt, a newly uploaded but unused duplicate media object is removed best-effort rather than left orphaned in chat-media.
- The service exports its UUID generator for the composer and validates the sender and target conversation on idempotency lookup.
- Validation is source-level only. Real Storage cleanup permissions, duplicate submission under poor connectivity, and Supabase unique-index/RLS behavior remain unverified without a live test environment.


## Per-conversation draft recovery (2026-12-03)

- Added an IndexedDB-backed draft store with a versioned database and a dedicated object store; no new dependency was added because the project already includes `idb`.
- Authenticated drafts are keyed by account ID and conversation ID, so drafts remain isolated between accounts and chats on the same device.
- Composer text and a minimal reply-context snapshot are restored when a conversation is reopened or the page is refreshed.
- Empty drafts are removed after the composer is cleared; successful sends clear the in-memory composer state, which triggers removal of the persisted draft.
- Pending cloud-send identity now includes the active conversation ID, preventing the same draft fingerprint from reusing an idempotency ID in a different chat.
- Binary attachment recovery is implemented as a best-effort IndexedDB feature; see the follow-up notes below. If browser quota or file structured-clone support rejects the attachment, the text/reply draft is retained and the file must be reattached.
- Validation is source-level only. IndexedDB behavior, refresh/reopen recovery, quota/private-browsing failures, account switching, and iOS/Android runtime behavior still require a live Preview and device testing.

- A follow-up race review removed the message-history loader's old composer reset, which could otherwise erase a restored draft after a slow network response. Draft hydration now clears the previous chat's composer before reading the new key and ignores stale reads after chat switches.
- If IndexedDB restoration fails, the client does not interpret the empty fallback as an instruction to delete a previously saved draft. New text entered in that session can still be saved.

- Draft records now also attempt to persist the selected attachment `File` and its media kind in IndexedDB. On restore, the preview URL is recreated from the stored file; switching conversations releases the previous preview.
- If the browser rejects the attachment write (for example, due to storage quota), the service retries with text/reply data only. Attachment-only drafts are retained when storage succeeds; failed attachment persistence does not block the message text from being saved.
- Attachment restoration is still unverified on Safari/iOS and Android. Browser storage eviction, quota behavior, and file structured-clone compatibility require live device testing.


## Messenger message identity correction

- Removed the 3-second content-fingerprint suppression from the message-list deduplication helper. It incorrectly discarded legitimate consecutive messages when the same sender sent identical text or media within that window.
- The helper now removes only repeated records with the same persisted message ID; distinct IDs remain distinct messages.
- This is a source-level correction. Repeated rapid sends, optimistic/server reconciliation, realtime refresh, browser build, and mobile-device behavior still require runtime verification.


## Voice-message retry idempotency

- Backend voice sends now retain a client message UUID for retries of the same recorded Blob in the same chat, including retries after an uncertain network response.
- The stable UUID is sent with the message insert so a retry cannot create a second message row when the first insert already committed.
- If a retry uploads a new Storage object but the server returns the earlier message row, the unused uploaded object is removed best-effort.
- The retry identity is cleared only after the message and chat preview update complete; failures retain it for another attempt.
- Source-level review only. Actual Supabase unique-constraint behavior, Storage RLS/deletion, network interruption, and browser/mobile voice recording still require runtime verification.



## Voice-message retry recovery (2026-12-03)

- A failed voice send now retains the exact recorded Blob and exposes an explicit retry action in the composer; the user does not have to record the same message again.
- The retry UI carries the original client_message_id explicitly, so the idempotency key survives switching to another conversation and back, even if the in-memory pending identity ref was reused by another chat.
- The failed recording can be discarded explicitly. Starting a fresh recording clears the previous failed recording and its pending identity.
- The retry action remains source-level only. It still requires live verification for upload failures, ambiguous POST timeouts, server-side unique constraints, and Storage permissions on iOS/Android browsers.
- A local chat-preview cache failure after the message row is confirmed no longer reports the voice send as failed. The message remains visible and the composer clears its retry identity; a separate toast reports that only the chat-list preview could not refresh.
