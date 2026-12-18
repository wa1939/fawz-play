# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 1.x (main) | ✅ |
| earlier snapshots | ❌ |

## Known authorization notes

`verify_jwt = false` on most Edge Functions means each function checks its caller itself. The current matrix is in [docs/FEATURES.md → Edge Function authorization](docs/FEATURES.md#edge-function-authorization). Two functions deserve attention when you deploy:

- `send-tournament-announcements` is a server-only email job. The gateway checks the JWT. The handler accepts only `POST` with the configured service-role bearer before it reads the request body or opens a privileged client. This also applies to dry runs. `OPTIONS` responds to preflight without running the job. Keep this credential in the trusted scheduler, never in a browser or a `VITE_` variable. See [operator instructions](docs/OPERATIONS.md#tournament-email).
- `match-check-in` verifies the caller's JWT and the scan scope is enforced by the `match-check-in` RPC; the function does not independently re-check the admin role.

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

1. If the repository is published, use GitHub's private vulnerability reporting (**Security → Report a vulnerability**); from a release archive, use the maintainer contact listed in the release notes,
2. email the maintainers listed in the repository profile with the subject `[fawz-security]`.

Include the affected file/function, a reproduction or proof of concept, and the impact. Please coordinate disclosure privately; this project does not offer a guaranteed response time.

## What counts

- Authentication or authorization bypass (RLS policies, `requireAdmin`, SSO allow-list, QR token forgery/replay).
- Secret leakage (service-role keys, VAPID private keys, webhook secrets) in code, logs or builds.
- Injection in SQL functions reachable from the browser, or unsanitized redirect targets (`redirectTo`).
- PII exposure of roster/profile data.

Out of scope: missing rate limiting on a self-hosted instance without a reverse proxy, phishing, issues in third-party services (Supabase, Resend) — report those to the provider.

## Hardening checklist for operators

- Keep `verify_jwt = false` only for the functions listed in `supabase/config.toml` with a comment; every other function must require a user JWT.
- Rotate `QR_TOKEN_SIGNING_SECRET`, VAPID private key and webhook secrets periodically; never commit `supabase/functions/.env`.
- Run `npm run check:hygiene` in CI — it fails on credential literals, JWT-shaped values and committed env files.
- Configure `public.sso_allowed_domains` if you enable SSO; otherwise every provider domain is accepted.
- Serve the frontend over HTTPS only; the service worker and Web Push require a secure context.
