# Configuration reference

Fawz has three configuration surfaces. **Nothing organization-specific is hardcoded**: name, support address, timezone, providers and redirect origins all come from the environment (`src/config/app.ts` and `supabase/functions/_shared/email/config.ts` read them).

## 1. Browser (Vite) — `.env`

Copy `.env.example` to `.env`. Values are embedded in the bundle; never put secrets here.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `VITE_SUPABASE_URL` | yes | — | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | — | New `sb_publishable_…` key (legacy anon JWT also works) |
| `VITE_SUPABASE_PROJECT_ID` | recommended | — | Project ref (used by tooling) |
| `VITE_APP_TIMEZONE` | no | `UTC` | IANA zone for schedules and display (e.g. `Europe/Paris`, `Europe/London`). DST-aware. |
| `VITE_SUPPORT_EMAIL` | no | `support@example.com` | Shown in footers and "whitelist us" mail-to links |
| `VITE_ORGANIZER_NAME` | no | — | Organizer line next to the brand (e.g. "Northside Sports Club") |
| `VITE_EMAIL_SENDER_DOMAIN` | no | — | Verified sender domain, enables the "ask IT to whitelist us" helper |
| `VITE_AUTH_PROVIDERS` | no | — | SSO buttons, grammar in docs/AUTHENTICATION.md |
| `VITE_AUTH_PASSWORD_DISABLED` | no | `false` | `true` hides the password form and sign-up link (SSO-only) |
| `VITE_AUTH_SCOPES` | no | — | Extra OAuth scopes (space separated) |
| `VITE_AUTH_QUERY_PARAMS` | no | — | Extra authorize params, `k=v\|k=v` |

Missing Supabase values fail fast at boot with a message pointing to this file.

## 2. Edge Functions — Supabase secrets

Set with `supabase secrets set --env-file supabase/functions/.env` (template: `supabase/functions/.env.example`). `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by the platform.

| Secret | Used by | Purpose |
|---|---|---|
| `SITE_URL` | auth-email-hook, redirect validation, announcements | Public origin of the frontend (`https://fawz.example.com`). Local fallback `http://localhost:8080`. |
| `ALLOWED_REDIRECT_ORIGINS` | all auth entrypoints | Comma-separated extra origins allowed as redirect targets. |
| `APP_NAME` | email | Product name in emails (`Fawz`). |
| `EMAIL_FROM` | email | From header, e.g. `Fawz <no-reply@mail.example.com>`. |
| `SUPPORT_EMAIL` | email | Support address in templates. |
| `EMAIL_PROVIDER` | transport | `resend` (default) or `console` (logs only). |
| `RESEND_API_KEY` | transport | Resend API key. |
| `SEND_EMAIL_HOOK_SECRET` | auth-email-hook | Standard-Webhooks secret from the Auth Hooks dashboard (`v1,whsec_…`). |
| `RESEND_WEBHOOK_SECRET` | handle-email-events | Svix signing secret for Resend delivery webhooks (`whsec_…`). |
| `PREVIEW_EMAIL_SECRET` | preview-transactional-email | Bearer token for template previews. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | push | Web Push keys (`npx web-push generate-vapid-keys --json`); subject is a `mailto:`. |
| `INTERNAL_PUSH_SECRET` | announcement trigger | Match the server-side Vault value `internal_push_secret` and set the endpoint in `push_function_url`. See [Deployment](DEPLOYMENT.md#vapid-keys-push). |
| `QR_TOKEN_SIGNING_SECRET` | issue-qr-token, match-check-in | HMAC secret for attendance QR tokens (≥ 32 random bytes). |
| `EDGE_SERVICE_ROLE_KEY` | optional | Explicit service-role key if you prefer not to rely on the injected `SUPABASE_SERVICE_ROLE_KEY`. |

## 3. Database

| Object | How to set | Purpose |
|---|---|---|
| `public.user_roles(user_id, role)` | SQL | `admin` role for organizers. |
| `public.invited_guests` | `scripts/import-athletes.mjs` or SQL | The roster: who may sign up (email, names, gender, optional athlete number). |
| `public.signup_allowed_domains` | SQL | Domains that may sign up without a roster row (`example.com`, `example.org` are seeded). |
| `public.sso_allowed_domains` | SQL | SSO domain allow-list (empty = allow all). |
| `public.email_send_state` | SQL | Email dispatcher tuning (batch size, TTLs, retry window). |
| Vault secrets | Dashboard → Project Settings → Vault | `email_queue_service_role_key` and `project_url` are read by the pgmq dispatcher migration; set both if you use the queued dispatcher (`cron.job` → `process-email-queue`). |
| Storage | Dashboard → Storage | Verify the **private bucket named `match-photos`** (policies are in the migrations). |

## 4. Supabase Auth dashboard

- **Site URL**: your frontend origin.
- **Additional Redirect URLs**: the same origin with `/**`, plus `http://localhost:8080/**` and `http://127.0.0.1:4173/**` for development.
- **Providers**: see docs/AUTHENTICATION.md.
- **Auth Hooks → Send Email**: `https://<project-ref>.supabase.co/functions/v1/auth-email-hook` (+ secret).
