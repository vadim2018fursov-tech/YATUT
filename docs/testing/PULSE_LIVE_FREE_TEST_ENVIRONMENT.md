# PULSE LIVE — no-cost test environment

Status: preparation guide only. No LiveKit account, project, provider secret or infrastructure has been created.

## Recommended first test mode

Use a separate **LiveKit Cloud Build** project only for short, controlled creator/viewer smoke tests. The current published Build plan is $0/month, requires no credit card, and has hard monthly caps. The published allowances include:

- 5,000 WebRTC participant minutes per month.
- Up to 100 concurrent WebRTC connections.
- 50 GB downstream data transfer per month.

These are test allowances, not a promise of free production hosting. On the free Build plan, requests fail after a metered allowance is exhausted; there is no automatic paid overage on that plan. Re-check the current quota page immediately before creating the test project.

Official references:
- https://livekit.com/pricing
- https://docs.livekit.io/deploy/admin/quotas-and-limits/

## Scope and safeguards

- Use a separate test project and test accounts. Do not connect production users or announce the feature publicly.
- Start with one host and one viewer, then a small number of invited testers.
- Keep recordings, ingress, egress, AI agents and inference disabled. The initial PULSE LIVE flow needs only real-time WebRTC media.
- Do not add a payment method or select a paid plan.
- Stop testing before approaching any monthly cap. The Build plan has hard caps, not an unlimited allowance.
- Never put LiveKit API secrets in `VITE_*`, frontend code, GitHub commits, browser storage, or client-visible configuration.

## Setup sequence (manual account-owner steps)

1. Open LiveKit pricing and choose the free Build plan. Confirm the current allowance and that no payment method is required.
2. Create a dedicated test project, not a production project.
3. In the project dashboard, copy the server API endpoint, WebSocket endpoint, API key and API secret.
4. Keep the API secret private. Do not paste it into this repository or a chat message.
5. In a separate approved Supabase test environment, configure the server-side Edge Function secrets listed below.
6. Deploy the LIVE migration and Edge Functions to that test environment only, after reviewing the SQL/RLS and function settings.
7. Run a one-host/one-viewer test. Check stream creation, camera/microphone permission, publishing, viewer subscription, chat, host stop and cleanup.
8. Record actual device/browser versions and results before increasing test concurrency.

## Server-side Supabase Edge Function secrets

Set these only in the **test Supabase project**:

- `LIVEKIT_API_URL`: HTTPS server API endpoint from LiveKit.
- `LIVEKIT_WS_URL`: WSS endpoint used by browser/mobile clients.
- `LIVEKIT_API_KEY`: test project API key.
- `LIVEKIT_API_SECRET`: test project API secret.
- `PULSE_LIVE_CRON_SECRET`: a separately generated high-entropy secret for the reconciliation endpoint.

Supabase also provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions. Do not expose the service-role key to clients.

## Why not self-host at this stage

Self-hosting is open source, but it is not infrastructure-free. A secure public deployment requires a domain, trusted TLS, a VM with direct WebRTC UDP/TCP port access, firewall configuration and operational monitoring. TURN may also be needed for restrictive networks. The user's current workflow is mobile-only, so a production-grade self-hosted server would add avoidable setup and operations risk.

Official references:
- https://docs.livekit.io/transport/self-hosting/deployment/
- https://docs.livekit.io/transport/self-hosting/ports-firewall/

## Stop conditions

Do not proceed to public release if:
- the free Build allowance or plan terms have changed;
- any step requests payment or plan upgrade;
- the provider test project is not isolated from production;
- the Edge Function secrets or database migration cannot be safely restricted to the test project;
- either physical iPhone or Pixel 9 Pro fails camera, microphone, audio routing, background/foreground or reconnect tests.

No account creation, plan selection, payment, secrets setup, migration, deployment or production change is performed by this guide.
