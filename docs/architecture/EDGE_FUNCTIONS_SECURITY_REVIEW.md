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

## Database access review — pg_net queue exposure

A read-only privilege check of the live Production project found an additional security issue related to the same push path:

- Production currently runs `pg_net 0.20.4` and `supabase_vault 0.3.1`.
- Effective PostgreSQL privileges currently allow both `anon` and `authenticated` to use the `net` schema, select from `net.http_request_queue`, and execute `net.http_post`.
- The queue table includes a `headers jsonb` column. The queue count was zero at the time of inspection, but requests can temporarily place the shared push header there.
- `anon` and `authenticated` are `NOLOGIN` roles. The `net` schema's inclusion in the PostgREST exposed-schema list could not be confirmed from the database setting, so this audit does **not** claim a directly exploitable public REST endpoint.
- The application-level caller found is the `SECURITY DEFINER` trigger function `public.dispatch_yatut_push_notification`, owned by `postgres`. No other application-owned function was found calling `net.http_*` in this scan.
- The effective SQL privileges are broader than the push trigger requires and should be narrowed or superseded by the role-scoped queue protections in pg_net 1.0.0. Supabase also warns that database-login roles can inspect queued headers while requests are pending.

Recommended Production hardening, after a complete dependency check and explicit approval:
1. Prioritize removing client-role visibility into queued request headers. Revoke effective `SELECT` access to `net.http_request_queue` and `net._http_response` from roles that do not have an operational need, then verify the effective grants.
2. Do **not** blindly revoke `USAGE` on `net` or `EXECUTE` on `net.http_post` from Supabase API roles. Supabase's documented pg_net 1.0.0 behavior explicitly preserves platform access for `anon`, `authenticated`, and `service_role`; a blanket revoke could break supported flows and is not the recommended upgrade path.
3. Test the pg_net 1.0.0 migration path. The new optional `rolename` parameter scopes queued requests/responses to the specified role. For this trigger, validate a request queued as `postgres` and verify that client roles cannot read its headers.
4. Confirm the trigger owner `postgres` can still enqueue and send a request, and re-test notification insertion plus successful delivery.
5. Re-check privileges after the planned upgrade. Supabase's November 30, 2026 changelog says pg_net 1.0.0 is planned for the Postgres image in the week of January 25, 2027; it changes queue RLS and role-scoped request visibility.

## DEV project readiness — read-only check

The separate free `YATUT-DEV` project is `ACTIVE_HEALTHY` and has:
- `supabase_vault 0.3.2` and the `vault.decrypted_secrets` view.
- No `pg_net` extension and no `net` schema.
- Zero application tables in `public`.

No secret was created and no extension or schema was changed. Vault is available in DEV, but the database webhook path cannot yet be exercised there: the application schema is absent and `pg_net` is not installed. Restore the reviewed schema first, then install/verify the required extension and test the Vault-backed trigger with disposable DEV-only credentials.

