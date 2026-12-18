# Contributing to Fawz

Thanks for helping run better tournaments. This page is the short version of "how to land a change without breaking the gate".

## Development setup

```sh
git clone https://github.com/wa1939/fawz-play.git
cd fawz-play
npm ci
cp .env.example .env           # point at your Supabase project
npm run dev                    # http://localhost:8080
```

Branch from `main` with a conventional prefix: `feat/…`, `fix/…`, `docs/…`, `chore/…`.

## The gate every PR must pass

```sh
npm run typecheck && npm run lint && npm test && npm run test:contrast && npm run check:hygiene && npm run build && npm run test:e2e && npm run audit:prod
```

CI runs the same list. If you touch SQL, also run `npm run verify:db` against a local stack and say so in the PR.

## Conventions

- **Bilingual strings.** Every user-facing string is `t('عربي', 'English')`. Keep the Arabic first and natural, not machine-translated.
- **Identity from config.** Import the product name, taglines, support email and timezone from `src/config/app.ts`; Edge Functions read them from `_shared/email/config.ts`. Never hardcode a host, project ref or organization.
- **Error codes.** Business rules raise `FAWZ_<WHAT_WENT_WRONG>` (`raise exception 'FAWZ_…' using errcode = '…'`). Add the mapping to the UI toast in the same change.
- **Database rules live in SQL.** New behaviour that spans tables is a `SECURITY DEFINER` function with `revoke` + explicit `grant execute`, plus a pgTAP test in `supabase/tests/`. New migrations are timestamped files in `supabase/migrations/`; never edit an applied migration — add a new one.
- **Edge Functions are pure where possible.** Keep helpers free of `Deno.*` at module top level so they can be unit-tested under Node (`supabase/functions/**/*.test.ts`). Every new function needs an entry in `supabase/config.toml` (`verify_jwt` true/false with a comment) — `src/test/release-config.test.ts` fails otherwise.
- **Redirects.** Validate every browser-supplied redirect with `optionalRedirectTo` / `sanitizeRedirectTo` from `_shared/admin-auth.ts`.
- **Strictness.** `no-explicit-any` is an error in `src/features/tournament/api` and `src/features/attendance`; warnings elsewhere should not grow.
- **PWA.** Never cache `/rest`, `/auth`, `/realtime`, `/functions`, `/storage` paths; keep `sw.js` sentinels intact (`__CACHE_VERSION__`, `__PRECACHE_MANIFEST__`, `__RUNTIME_ASSET_ALLOWLIST__`).
- **Accessibility.** New colour tokens must pass `npm run test:contrast` (AA, 4.5:1); keep touch targets ≥ 44px and label icon-only buttons.
- **Hygiene.** No credentials, JWT-shaped strings, athlete exports or demo-user seeds in the tree (`npm run check:hygiene`).

## Adding a sport

1. Insert into `public.sports` (key, ar/en names, icon, sort order) in a new migration; add `sport_registration_rules` if the registration policy differs.
2. Add the key to `SportKey` / `SPORT_META` in `src/lib/sports.ts` (emoji + colour token) and a `--sport-<key>` token in `src/index.css`.
3. If the scoring model differs (heats, sets, innings), add a dedicated panel under `src/features/admin-tournament/` and the matching RPCs + pgTAP tests.

## Adding an SSO provider

Usually no code: add the token to `VITE_AUTH_PROVIDERS` (grammar in `src/lib/sso.ts`) and configure the provider in Supabase. If it needs a new client call shape, extend `AuthContext.signInWithProvider` and `src/lib/sso.test.ts`.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org): `feat: pot-based double elimination draw`, `fix(auth): consume PKCE code once on /auth/callback`, `docs: SAML setup steps`. Breaking changes note `!` and the migration to run.

## Pull requests

- Fill in the PR template: what, why, how it was tested, screenshots for UI (Arabic **and** English).
- Keep diffs focused; one concern per PR.
- Add or update tests for the behaviour you changed. Bug fixes get a regression test.
- By opening a PR you agree that your contribution is licensed under the repository's MIT license.

## Reporting issues

Use the bug or feature templates. For security, read [SECURITY.md](SECURITY.md) first — never post vulnerabilities publicly.
