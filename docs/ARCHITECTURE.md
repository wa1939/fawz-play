# Architecture

Fawz is a **React 18 + Vite** single-page PWA talking to **Supabase** (Postgres, Auth, Realtime, Storage, Edge Functions). There is no custom API server: the browser calls PostgREST tables/views directly under Row-Level Security, and every multi-step business rule is a `SECURITY DEFINER` SQL function (RPC) with explicit grants.

```
Browser (PWA)
  ├─ React Router routes (src/App.tsx)
  ├─ TanStack Query hooks → supabase-js (typed by src/integrations/supabase/types.ts)
  ├─ Realtime channels (match scores, memories photos)
  ├─ Service worker: versioned shell cache, never caches /rest, /auth, /realtime, /functions, /storage
  └─ Web Push subscriptions (VAPID public key from get-vapid-public-key)
        │
        ▼
Supabase
  ├─ Auth: password · OTP · magic link · recovery · OAuth/OIDC/SAML SSO
  │    ├─ trigger on auth.users: assert_sso_domain_allowed() → handle_new_user() → public.profiles
  │    └─ "Send Email" hook → functions/auth-email-hook (Standard Webhooks signed)
  ├─ Postgres: 123 migrations; RLS on every public table; private schema for rules/staging
  ├─ Edge Functions (Deno): 19 functions, see matrix below
  ├─ Storage bucket: match-photos (memories page)
  └─ pg_cron + pgmq: email queue and reliability helpers
        │
        ▼
Resend (email)  ──webhooks──▶  functions/handle-email-events  →  public.suppressed_emails
```

## Frontend

| Path | Role |
|---|---|
| `src/App.tsx` | Route table. `ProtectedRoute` (session + profile + onboarding + `must_change_password`) and `AdminRoute` (`user_roles.role = 'admin'`). |
| `src/pages/` | One file per route: splash, login, login-code, verify-email, auth/continue, auth/callback, signup, forgot/reset/set-password, onboarding, home, tournaments, match, check-in, free-agents, peers, memories, notifications, more, profile, player profile, `admin/*`. |
| `src/features/tournament/api/` | Typed commands and queries against RPCs; **strict TypeScript** (`no-explicit-any` is an error here). |
| `src/features/attendance/` | QR badge for attendees, scanner UI and check-in page. |
| `src/features/admin-tournament/` | Fixture controls, draft scheduler, match operations panel, roster builder, schedule export. |
| `src/lib/auth-flow.ts` | Parses callback URLs (`type`, `token_hash`, `token`, `code`, `access_token`), applies sessions explicitly (`detectSessionInUrl: false`), `waitForAuthSession`. |
| `src/lib/sso.ts` | Parses `VITE_AUTH_PROVIDERS` into `SsoEntry[]`; `PASSWORD_LOGIN_DISABLED`. |
| `src/lib/appTime.ts` | Wall-clock ↔ ISO conversion in the configured IANA zone (DST-aware), display formatter. |
| `src/config/app.ts` | Instance identity: name, taglines, support email, organizer line, timezone. |
| `src/lib/serviceWorker.ts` + `public/sw.js` | Registration, update prompt (`SKIP_WAITING`), push handler that sanitizes notification targets to app routes. |
| `src/contexts/LanguageContext.tsx` | `lang: 'ar' \| 'en'`, `dir`, `t(ar, en)`; persisted in `localStorage['fawz-lang']`. Default Arabic. |

### Auth session handling

- `createClient(..., { auth: { flowType: 'pkce', detectSessionInUrl: false } })` — credentials in URLs are consumed only by the explicit callback pages (`LegacyAuthContinuePage` for email links, `AuthCallbackPage` for OAuth/SSO codes).
- `AuthProvider` exposes `signIn`, `signInWithProvider`, `signOut`, `beginAuthEntry()` (an intent handle that lets late auth events complete a navigation), profile loading and `isAdmin`.
- Onboarding is a local flag per user (`fawz_onboarded_<userId>`); `ProtectedRoute` redirects to `/onboarding` until it is set.

## Database

- Migrations are plain SQL in timestamp order; `supabase db reset` reproduces the full schema (two baseline migrations were added so the chain no longer depends on out-of-band tables).
- Every public table has RLS enabled. Writes from the browser happen only through RPCs that check roles (`has_role`, `user_roles`), state machines (`FAWZ_INVALID_TRANSITION`), windows (`FAWZ_REGISTRATION_CLOSED`, `FAWZ_DEADLINE_PASSED`) and roster contracts (`FAWZ_FOOTBALL_GOALKEEPER_REQUIRED`, …).
- Error codes: every `raise exception 'FAWZ_*'` maps to a bilingual toast in the UI. See CONTRIBUTING.md for the naming rule.
- Core tables: `profiles`, `user_roles`, `invited_guests` (roster), `signup_allowed_domains`, `sso_allowed_domains`, `sports`, `tournaments`, `tournament_registrations`, `tournament_participants`, `tournament_teams`, `tournament_groups`, `tournament_matches`, `match_lineups`, `match_events`, `match_result_history`, `match_attendance`, `fixture_draws`, `fixture_draw_logistics`, `bowling_heats*`, `notifications`, `push_subscriptions`, `match_photos`, `email_send_log`, `suppressed_emails`.

## Edge Functions (Deno)

`verify_jwt = false` means the function validates the caller itself (opaque publishable keys, signed webhooks or public entrypoints with internal checks); `true` lets the gateway require a user JWT.

| Function | JWT | Purpose |
|---|---|---|
| `request-signup` | off | Public: roster lookup → invite or recovery email (anonymous response) |
| `request-password-reset` | off | Public: recovery email for eligible roster emails |
| `verify-login-otp` | off | Public: consumes a reserved one-time code |
| `get-vapid-public-key` | off | Public: Web Push public key |
| `save-push-subscription` | off | Stores a subscription for the signed-in user |
| `send-push-notification` | off | Sends (test or admin-scoped) pushes |
| `schedule-reminders` | on | Operator preview of the upcoming match count; no broadcasting |
| `send-tournament-announcements` | on | Server-only email job. The handler verifies the configured service-role bearer before processing. No push broadcast. |
| `issue-qr-token` / `match-check-in` | off | Signed, expiring QR tokens; scanner check-in |
| `admin-create-user`, `admin-generate-otp`, `admin-generate-activation-link`, `admin-set-temp-password`, `invite-guest` | off | Admin account recovery (`requireAdmin`) |
| `complete-password-change` | off | Verifies bearer with Auth, finalizes password cycle |
| `auth-email-hook` | off | Supabase "Send Email" hook (Standard Webhooks verified) → Resend |
| `handle-email-events` | off | Resend delivery webhook (Svix verified) → suppression list |
| `preview-transactional-email` | off | Renders a template behind `PREVIEW_EMAIL_SECRET` |

Shared modules: `_shared/admin-auth.ts` (admin check, redirect sanitization), `_shared/email/config.ts` (identity, origins), `_shared/email/transport.ts` (Resend/console), `_shared/email/webhooks.ts` (signature verification + event parsing), `_shared/email/suppression.ts`, `_shared/qr-token.ts`, `_shared/transactional-email-templates/*` (React Email).

## PWA & notifications

- `public/manifest.webmanifest` (standalone, portrait, maskable icon, shortcuts) and `scripts/inject-sw-manifest.mjs`, which hashes the Vite build into a `CACHE_VERSION`, precaches the shell (`index.html`, offline page, icons, entry chunks) and allow-lists hashed assets for runtime caching. API paths are **never** cached.
- Push: the service worker sanitizes `data.url` to known app routes before showing a notification; `notificationclick` focuses or opens the window.
- Published notices can trigger server-side `web-push` delivery through the [VAPID and Vault settings](DEPLOYMENT.md#vapid-keys-push). Kickoff alerts belong to calendar exports, not an automatic push job.

## Time, language, fonts

- Timezone is an instance setting (`VITE_APP_TIMEZONE`, default `UTC`); admins enter local wall-clock times which are converted with the zone's offset at that instant.
- Arabic is the default language with RTL layout; every user-facing string is a `t(ar, en)` pair.
- No webfonts are downloaded: the UI uses the system font stack (Arabic fallback: Segoe UI, Tahoma, Noto Sans Arabic).
