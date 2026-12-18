# Testing

## Layers

| Layer | Command | Scope | Runs in CI |
|---|---|---|---|
| Types | `npm run typecheck` | `tsc -p tsconfig.app.json --noEmit` (strict) | yes |
| Lint | `npm run lint` | eslint; `no-explicit-any` is an **error** in `src/features/tournament/api` and `src/features/attendance` | yes |
| Unit / component | `npm test` (Vitest) | `src/**/*.test.ts(x)` in jsdom (components, pages, contexts, parsers) and `supabase/functions/**/*.test.ts` in Node (pure Edge helpers: webhook verification, transport, URL planning, OTP logic, QR tokens); the file count is whatever `npx vitest list` reports for the tree, so it is not pinned here | yes |
| Contrast | `npm run test:contrast` | WCAG AA on the design-token pairs (primary, secondary, accent, destructive, background, card, muted, live status) | yes |
| Hygiene | `npm run check:hygiene` | git-aware scan for committed env files, JWT-shaped values, credential literals, private keys, athlete exports, demo patterns | yes |
| Build | `npm run build` | Vite build + service-worker manifest injection (fails on unresolved sentinels or missing precache files) | yes |
| Browser smoke | `npm run test:e2e` | Playwright (chromium + Pixel 7): splash/login rendering, RTL/LTR, offline page, manifest, scanner-safe auth pages | yes |
| Audit | `npm run audit:prod` | `npm audit --omit=dev --audit-level=critical`; `npm run audit:known` lists every high+ advisory (see below) | yes |
| Database | `npm run verify:db` | `supabase db reset` + 33 pgTAP suites (`supabase/tests`) against a local stack | **no** (needs Docker) |
| Mutation e2e | `RUN_TOURNAMENT_MUTATION_E2E=1 …` | Full tournament lifecycle against a **disposable** project; refuses production hosts/refs and localhost without a second opt-in | no |

`npm run verify:release` = database + all frontend gates.

## What the automated gate proves

- Every route, page and component test passes with the Fawz design tokens; all token pairs meet AA contrast.
- SSO: provider grammar parsing (`src/lib/sso.test.ts`), callback page behaviour (`src/pages/AuthCallbackPage.test.tsx`), context contract (`AuthContext` exposes `signInWithProvider`), domain allow-list migration contract.
- Email: Standard-Webhooks signature verification (Supabase `webhook-*` and Svix `svix-*` forms, tamper/staleness rejection), Resend transport (payload, idempotency header, error mapping, console masking), delivery-event parsing, auth-hook URL planning, template one-time-link contract.
- PWA: versioned cache names, API paths excluded from caching, notification target sanitization, manifest + icon presence.
- Repo: no vendor SDK imports, no hardcoded project refs/hosts, every function has an explicit `verify_jwt` entry, community files present.

## Known dependency advisories (as of 1.0.0)

`npm audit --omit=dev --audit-level=high` reports the chains listed below whose only upstream fixes are major version jumps (`react-router` and `react-router-dom` are one chain). They are tracked here so the decision is explicit, not silent:

| Chain | Severity | Why it stays for 1.0.0 | Mitigation in Fawz |
|---|---|---|---|
| `exceljs` → `unzipper`, `archiver`, `glob`, `uuid` | high / moderate | Fix is `exceljs@1.7` (a downgrade from 4.4). | Fawz only **writes** `.xlsx` exports with exceljs; it never extracts archives, so the Zip-Slip path is unreachable. |
| `react-router-dom@6` → `react-router` | high / moderate | Fix is React Router 7 (breaking). Planned migration. | Navigation targets are literal app routes; notification deep links are sanitised to an allow-list of routes before `navigate`. |
| `zod@3` | high | Fix is zod 4 (breaking). Planned migration. | Used only for small form payloads (bounded input lengths); no unbounded collection validation. |

`npm run audit:prod` therefore fails only on **critical**; `npm run audit:known` prints the full high+ list for reviewers.

## Fixture rendering (visual QA without a backend)

`npm run fixtures:dev` serves `fixtures/` on `http://127.0.0.1:4711` with a separate Vite config (`vite.fixtures.config.ts`). It mounts the **real** `AppRoutes` from `src/App.tsx` over a fixture `AuthContext` value and a fake Supabase client aliased in place of `@/integrations/supabase/client`. Data in `fixtures/data.ts` is synthetic (invented teams, people, venues and results). Add `?as=player|captain|admin` to the first URL to pick a persona.

- The production build never includes it: `vite build` uses `vite.config.ts`, whose only entry is `index.html`; `fixtures/` is type-checked separately with `npm run typecheck:fixtures` (`tsconfig.fixtures.json`).
- No session is forged and no route is bypassed: `ProtectedRoute` runs normally against the fixture context value; the fake client only answers the queries the real code asks.
- The [screen index](TOUR.md) and [capture list](screenshots.json) distinguish fixture routes, the signed-out production build and a development sign-in page with optional providers. Chromium phone shots use mobile viewports. The announcement drafts are unsent and the codes are synthetic.
- It proves that the real components render well-formed states (bracket, standings, live match, rosters, QR, organizer console, inbox, SSO buttons). It proves **nothing** about RLS, RPCs, Edge Functions or a live IdP.

To refresh the tour, open the fixture routes in Chromium, switch language in the app and save reviewed screenshots under `docs/assets/screens/`. Keep the fixture server local.

## Embedded migration replay (no Docker)

The release check replays every file in `supabase/migrations/` in order into an in-memory **PGlite** database: `supabase/roles.sql` is preloaded first; `auth`, `storage` and `realtime` are minimal stub tables and helper functions; `pgmq`, `pgcrypto`, `uuid-ossp` and pgTAP are available; and `pg_net`, `pg_cron` and `supabase_vault` DDL is recorded and skipped as external-job placeholders.

Measured result for this tree (harness preloads `supabase/roles.sql` and runs `discard temp` between suites): **123/123 migrations apply, 0 errors**; the harness selects **24 of the 33 suite files** and all 24 pass — **441 assertions passed, 0 failed, 0 suite errors** (`000`, `003`–`011`, `013`–`015`, `017`–`025`, `029`, `032`). The other 9 suite files are **not evaluated** by the harness; the full set runs only through the Supabase CLI (`npm run verify:db` → `supabase test db`, needs Docker). Nothing is silently skipped: every suite the harness runs is listed with its plan and pass/fail counts in the run log.

**Isolated PGlite vs real Supabase.** The replay proves the migration SQL is syntactically valid, correctly ordered, and applies to an empty database given the expected roles and extensions. It does **not** prove anything that depends on real Supabase behaviour: GoTrue's triggers on `auth.users`, Storage policies, Realtime publications, `pg_net`/`pg_cron` jobs, vault secrets, RLS evaluated under real JWT claims, Edge Functions, or the 9 suite files the harness does not select.

## What it does not prove (be honest when you deploy)

- **A real SSO login** against Google/Microsoft/Keycloak/Okta (custom OIDC)/SAML — the grammar, the `signInWithOAuth`/`signInWithSSO` mapping, the login page states and the callback page are contract-tested against `@supabase/auth-js` typings (`src/lib/sso.test.ts`, `src/contexts/AuthContext.test.tsx`, `src/pages/LoginPage.test.tsx`, `src/pages/AuthCallbackPage.test.tsx`); a live IdP still needs provider credentials — verify manually after configuration (docs/AUTHENTICATION.md).
- **Full Supabase behavior** — run `npm run verify:db` against an isolated local project with Docker. The embedded compatibility result above covers a subset, not the complete hosted environment.
- **Email delivery** through Resend and the Supabase hook wiring — verified at unit level only.
- **Web Push on real devices**, QR scanning with a camera, and the full mutation e2e suite.

## Writing tests

- Component tests use Testing Library; wrap providers as needed (`LanguageProvider`, query client). `useAuth` is mocked in page tests.
- Edge helpers must stay pure (no `Deno.*` at module top level) so the Node project can import them; put side effects inside `Deno.serve` or pass them in.
- Keep `src/test/release-config.test.ts` in sync with reality — it is the contract that catches silent platform regressions.
