# ЯТУТ — Edge Functions security review

Audit date: 2026-12-26  
Scope: active Production Supabase Edge Functions, read-only inspection  
Production project: `yqskwqahmkeiconsrhoy`  
Repository branch: `integration/yatut-all-changes`

## Safety

This review read deployed source only. No function was deployed or changed, no secret was modified, and no Production data was changed. Secret values are intentionally omitted from this document.

## Active functions observed

| Function | Production version | JWT gateway | Repository source |
|---|---:|---|---|
| `send-web-push` | 3 | Disabled; function performs its own header-secret check | Sanitized source added to integration branch |
| `admin-user-sanctions` | 2 | Enabled; function also validates the caller via Auth and checks `profiles.founder` | Present |

## Critical finding — `send-web-push`

The deployed source contains:
- A hardcoded shared request-authentication secret.
- A hardcoded VAPID private key.

This is a credential-management vulnerability. These values must be treated as compromised and rotated. The public VAPID key is not secret; the private key is.

Required remediation, in order:
1. Create replacement values for the shared push invocation secret and VAPID key pair.
2. Store the replacement private values only in Supabase Edge Function Secrets.
3. Update the function source to read them from `Deno.env.get(...)`; fail closed if any required secret is missing.
4. Update the trusted caller that invokes `send-web-push` to use the replacement shared secret.
5. Deploy the function and update the caller in a coordinated window.
6. Verify web push delivery, then revoke/remove the old credentials.
7. Add the sanitized function source to `supabase/functions/send-web-push/index.ts` and a Deno type-check to CI. (Source preparation is now complete; type-check remains pending.)

Do not paste secret values into GitHub, issue comments, chat, logs, or this audit. Do not rotate until the caller path and deployment sequence are ready, because a one-sided change will stop push delivery.

The deployed function uses `verify_jwt=false` and relies on the shared header secret. This can be a valid machine-to-machine pattern only if the secret is strong, externalized, rotated, and never logged. Current hardcoding fails that standard.

## `admin-user-sanctions` review

Positive controls observed:
- Supabase gateway JWT verification is enabled.
- The function independently resolves the bearer token with `auth.getUser`.
- Caller authorization is based on the server-side `profiles.founder` value.
- Self-sanction is rejected.
- Founder targets are protected.
- Sanction type, reason length, and temporary duration are validated.
- Service-role credentials are read from environment variables, not embedded in source.

Reliability issue to address before relying on sanctions operationally:
- In the lift path, the Auth ban is cleared before the database sanction record is updated. If the database update fails, Auth may be unbanned while the sanction still appears active.
- In the apply path, previous active block records are lifted before the new sanction insert is confirmed. If insertion fails, the previous audit trail may already have been changed.
- Lifting a block updates the Auth ban state without first reconciling whether another active block sanction remains.

Recommended follow-up:
- Make sanction transitions transactional through a narrowly scoped server-side RPC or an idempotent state machine.
- Reconcile Auth ban state from the complete set of active sanctions, not from one row in isolation.
- Record and surface partial failures; do not report success when the database and Auth state disagree.
- Add tests for apply/lift failures between each external and database operation.

## Repository status

A sanitized copy of the deployed `send-web-push` entrypoint has now been added at `supabase/functions/send-web-push/index.ts` on `integration/yatut-all-changes`. The two hardcoded credentials were replaced with fail-closed environment reads:

- `YATUT_PUSH_SHARED_SECRET`
- `YATUT_VAPID_PRIVATE_KEY`

The source was checked against the deployed copy in memory: neither original credential remains in the committed file. No credential values were emitted or committed. The deployed function is still unchanged. A Deno type-check has not yet been run.

The database trigger function is still a separate blocker: it also contains the shared secret as a SQL literal. Before any deployment, prepare a DEV-only migration that retrieves the shared secret from an approved secret store (for example, Supabase Vault), and validate its grants and runtime access. Do not hardcode the replacement secret in SQL or migration history.

## Current gate

**Blocked for deployment.** Sanitized Edge Function source is prepared in GitHub, but the database trigger caller still requires a coordinated, secret-safe update. No secrets were rotated and no Edge Function or database function was deployed. Production push behavior remains unchanged. Next safe work: establish the Vault pattern in the separate DEV project, reconstruct the missing application schema needed to exercise the trigger, and add a Deno type-check. Production changes require fresh explicit approval.

## Push invocation path — confirmed from Production database

A read-only inspection of the live Production database confirmed that the trusted caller is not the browser client:

- An `AFTER INSERT` trigger named `dispatch_yatut_push_notification` runs on `public.notifications`.
- Its `SECURITY DEFINER` trigger function calls `net.http_post` to the `send-web-push` Edge Function.
- The request includes the `x-yatut-push-secret` header. Its value is hardcoded in the database function.
- The hardcoded database header value matches the shared secret embedded in the deployed Edge Function source. The value is intentionally not recorded here.
- The browser-side `pushNotificationService` only upserts/deletes the user's `push_subscriptions` row; it does not invoke the Edge Function directly.

This confirms that credential rotation must update **both** the database trigger function and the Edge Function as one coordinated change. Updating only the Edge Function would break every database-triggered push request; updating only the database function would also break delivery. The database function's replacement secret must be stored outside SQL source (for example, in Supabase Vault with tightly restricted access) and retrieved at execution time. Confirm the chosen secret-storage mechanism and permissions in DEV before preparing a Production migration.
