# ЯТУТ — technical baseline and production-readiness plan

Audit date: 2026-12-01  
Repository: `vadim2018fursov-tech/YATUT`  
Baseline branch: `main`

## Confirmed stack

- JavaScript (ES modules) and JSX
- React 19
- Vite 8
- CSS (custom stylesheets; no Tailwind configuration was found in the inspected root configuration)
- Supabase: Auth, PostgreSQL, RLS, Realtime, Storage, Edge Functions
- Deno 2 for Supabase Edge Functions
- Capacitor 8 for Android/iOS packaging
- Motion for React, Lucide React, Radix UI, Embla, Rive, Three.js / React Three Fiber
- PWA manifest and a custom service worker are present

## Current quality gates

- `npm ci` is the dependency installation contract; `package-lock.json` is present.
- `npm run build` is covered by the existing Build Check workflow.
- PULSE LIVE Edge Functions have a dedicated Deno type-check workflow.
- The current PULSE LIVE PR head was checked on 2026-12-01: Build Check and PULSE LIVE Edge Check both completed successfully.
- ESLint is configured and `npm run lint` exists, but lint is not yet part of the main CI quality gate.
- Node.js built-in test runner is now configured (`npm test`) with initial username normalization/validation tests.
- Full-repository ESLint baseline currently reports 142 errors and 73 warnings; the new CI checks only changed JS/TS files so legacy debt does not block unrelated documentation or UI work. This is a temporary ratchet, not a claim that the full codebase is lint-clean.
- CI now reports both the full dependency audit and a production-only audit; no automatic dependency upgrades are applied.

## Findings requiring controlled remediation

### 1. CSS architecture and cascade risk — high priority

- `src/App.jsx` imports the large `src/App.css` plus a long sequence of feature-specific CSS overrides.
- `src/main.jsx` imports another long sequence of versioned visual fixes.
- The inspected `src/App.css` is approximately 406 KB.
- This creates a large cascade surface, makes regressions difficult to isolate, and increases maintenance cost. File size alone does not prove runtime performance problems.
- Do not delete or reorder styles blindly. First inventory selectors/import order and capture visual baselines for key screens, then consolidate one feature at a time.

### 2. Frontend code organization — high priority

- `src/App.jsx` is approximately 181 KB and contains app-shell routing/orchestration alongside many imports.
- Route-level lazy loading is already present; preserve it and verify that large feature modules remain split into separate chunks.
- Gradually extract route configuration, app-shell state, and shared providers. Avoid a risky full rewrite.

### 3. Type safety — medium priority

- The frontend is JavaScript/JSX today; TypeScript is not configured as the application language.
- Adopt TypeScript incrementally for new domain services and shared data contracts first. Do not mass-convert stable pages.
- Keep Supabase row/RPC types generated from the actual schema after migrations are reviewed and applied in a controlled environment.

### 4. Automated tests — high priority

- Add a test runner and start with pure service/validation tests, then component tests for authentication, chat, profile, and media flows.
- Add end-to-end smoke coverage for critical user journeys after stable test accounts and a safe test backend are available.
- Never point destructive test suites at production data.

### 5. Security and backend governance — high priority

- Keep RLS as the authorization boundary; review every SECURITY DEFINER function, explicit grants, search_path, and cross-user access.
- Keep service-role credentials server-side only.
- Add dependency and secret scanning to CI after reviewing alert noise and permissions.
- Production migrations, Edge Function deployment, secrets, OAuth provider changes, and paid infrastructure require explicit approval.

### 6. Performance and mobile reliability — medium/high priority

- Baseline production build (2026-12-01): CSS 1,630.77 kB (247.57 kB gzip); main JS 1,394.45 kB (379.31 kB gzip); `MobileNav3DGlow` chunk 1,000.02 kB (265.85 kB gzip). Vite warns that chunks exceed 500 kB.
- Split the large 3D navigation feature and identify heavy imports in the main entry before changing dependencies.
- Verify image/video sizing, lazy loading, list virtualization where justified, and realtime subscription cleanup.
- Test PWA cache behavior carefully; avoid caching authenticated API responses or private user content.
- Verify keyboard, safe-area, camera/microphone, background/foreground, and network-reconnect behavior on physical iOS and Android devices.

### 7. Product UX and accessibility — continuous

- Establish shared design tokens and reusable primitives without changing the approved ЯТУТ visual identity.
- Audit keyboard focus, accessible names, contrast, reduced motion, touch target sizes, loading/empty/error states.
- Preserve Ukrainian-first UI and the approved wet-glass visual direction.

## Execution order

1. Establish CI gates: locked install, lint, production build, Edge Function type-check.
2. Fix baseline lint errors without behavior or visual changes.
3. Add automated tests for critical service logic and access rules.
4. Audit Supabase policies/RPCs and PULSE LIVE migration in a non-production environment.
5. Consolidate CSS by feature with screenshot/device regression checks.
6. Reduce app-shell complexity and improve chunk boundaries.
7. Incrementally introduce TypeScript and generated database types.
8. Run accessibility, performance, PWA, and physical-device release checks.

## Dependency audit snapshot (2026-12-01)\n\nThe production-only audit found one critical advisory: `cross-spawn@7.0.6`, reached through `@react-three/drei > cross-env`. The affected Windows batch-file argument parsing vulnerability is tracked as CVE-2026-137199 / GHSA-ghv9-86vm-4v8m; upstream fixed the 7.x line in 7.1.0. This is a dependency-tree finding, not evidence of exploitation in the browser app. PR #8 runs a lockfile-only compatible remediation, then requires tests, production build, and a clean production audit before committing the lockfile.

The full npm dependency graph reported 13 advisories: 7 moderate, 5 high, and 1 critical. Reported packages include `cross-spawn` (critical), `vite` (high), `source-map-js` (high), `tar` (high), `zod` (high), plus transitive tooling dependencies. npm marked fixes as available. The production-only audit is now separated in CI; use its output to prioritize runtime exposure. Do not run `npm audit fix --force` or accept major upgrades without a compatibility review. Dependabot is configured to propose weekly patch/minor and GitHub Actions updates; proposals require review.\n\n## Explicit non-goals for this audit

- No production database migration was applied.
- No Edge Function was deployed.
- No secrets or OAuth settings were changed.
- No paid service or infrastructure was activated.
- No unverified CSS was removed or reordered.
