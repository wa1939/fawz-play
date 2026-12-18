# Deployment runbook

Fawz = a **static frontend** (any static host) + a **Supabase project**. There is no proprietary hosting dependency.

## 0. Prerequisites

- Node 22+ (required by `@supabase/supabase-js`), npm, [Supabase CLI](https://supabase.com/docs/guides/cli) (`npx supabase --version`).
- A Supabase project (cloud) or a local stack (`npx supabase start`).
- Optional: a [Resend](https://resend.com) account with a verified domain for email; VAPID keys for push.

## 1. Database

```sh
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push --include-roles            # applies supabase/migrations in order (fresh project: all 123)
```

Then in the SQL editor (Dashboard → SQL):

```sql
-- your admin account (create the user first under Authentication → Users)
insert into public.user_roles (user_id, role) values ('<user-uuid>', 'admin');
-- sign-up allow-list (optional; the roster table is the primary gate)
insert into public.signup_allowed_domains (domain) values ('example.com') on conflict (domain) do nothing;
-- SSO allow-list (optional; empty = allow every provider domain)
-- insert into public.sso_allowed_domains (domain) values ('example.com');
-- queued email dispatcher (only if you enable the pgmq path)
-- select vault.create_secret('https://<ref>.supabase.co', 'project_url');
```

Storage → verify the **private bucket `match-photos`**.

## 2. Edge Functions and secrets

```sh
cp supabase/functions/.env.example supabase/functions/.env   # fill it in locally, never commit
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy --project-ref <ref>            # deploys every function in supabase/functions
```

`supabase/config.toml` carries the `verify_jwt` mode per function. The public entrypoints (`request-signup`, `request-password-reset`, `verify-login-otp`, `get-vapid-public-key`, `save-push-subscription`, `auth-email-hook`, `handle-email-events`) must stay `verify_jwt = false` — they validate the caller or the webhook signature themselves.

### VAPID keys (push)

```sh
npx web-push generate-vapid-keys --json
```

Put `publicKey` / `privateKey` in `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` and set `VAPID_SUBJECT=mailto:you@example.com`.

For announcement delivery, set `INTERNAL_PUSH_SECRET` on the Edge Function. In Supabase Vault, configure `internal_push_secret` with the same server-only value and `push_function_url` with the full HTTPS URL of `send-push-notification`. A VAPID key pair alone is not enough. The `notifications_send_push` trigger uses these settings to request delivery of the newly inserted notice. Keep private values out of frontend variables, SQL committed to Git and diagnostic output.

Verify on a **separate test installation**. Open [Notifications](assets/screens/inbox-en.png) on a supported browser, enable push and check site and system permissions. Use the [organizer form](assets/screens/phone-organizer-notifications-en.png) only when every account in that installation is a test account. **Send to All** is a broadcast. Check the inbox row separately from the OS notification, then tap to verify navigation. The screenshot shows an unsent draft.

### Resend (email)

1. Verify a sending domain; set `EMAIL_FROM=Fawz <no-reply@mail.yourdomain>` and `RESEND_API_KEY`.
2. Resend → Webhooks → endpoint `https://<ref>.supabase.co/functions/v1/handle-email-events`, events `email.bounced`, `email.complained`, `email.suppressed`, `suppression.added`. Copy the signing secret into `RESEND_WEBHOOK_SECRET`.
3. Supabase → Authentication → Auth Hooks → **Send Email** → HTTPS → `https://<ref>.supabase.co/functions/v1/auth-email-hook` → generate secret → `SEND_EMAIL_HOOK_SECRET`.

Without Resend, set `EMAIL_PROVIDER=console`: authentication emails are logged instead of sent (development only — Supabase will not fall back when the hook returns 200).

## 3. Frontend

```sh
npm ci
cp .env.example .env      # VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, optional instance settings
npm run build             # dist/ with the versioned service worker
```

Deploy `dist/` to any static host:

| Host | Notes |
|---|---|
| Vercel / Netlify / Cloudflare Pages | Framework preset *Vite*, build `npm run build`, output `dist`. |
| GitHub Pages | Set `base: '/<repo>/'` in `vite.config.ts` if served from a sub-path; the service worker must be at the scope root. |
| Any object storage + CDN | Serve `dist/`; ensure `sw.js` and `manifest.webmanifest` are served with `Cache-Control: no-cache` and correct MIME types. |

Headers that matter: `Cache-Control: no-cache` for `index.html`, `sw.js`, `manifest.webmanifest`; hashed assets may be cached `immutable`.

### Supabase Auth settings

- Site URL = frontend origin; Additional Redirect URLs = `<origin>/**`, `http://localhost:8080/**`, `http://127.0.0.1:4173/**`.
- Providers → see docs/AUTHENTICATION.md.

## 4. Post-deploy checks

1. If using Web Push, confirm the browser’s GET request to `get-vapid-public-key` returns the configured public key as JSON.
2. Open the site → `/login` renders in Arabic and English; "Have a code?" and "Forgot password" links exist.
3. `/signup` with a non-roster email → "If your email is on the invitation list…".
4. Admin: `/admin` loads the control room; `/admin/guests` can generate an activation link for a roster email.
5. Install the PWA (Android Chrome / iOS Safari → Add to Home Screen), go offline → the offline page shows; reconnect → the app reloads.
6. If push is configured: verify a test-only broadcast as described in [VAPID keys](#vapid-keys-push).

## 5. Scheduled jobs

`pg_cron` jobs live in the database (`select jobname, schedule, command from cron.job`). The migration chain creates `process-email-queue` (every 5 s, dispatches the pgmq email queue through a Vault-stored service key) when its wake trigger fires. `schedule-reminders` is a read-only 15-minute kickoff preview, not a push job. Match calendar exports include a local reminder.

## 6. Upgrading

```sh
git pull
npm ci
npx supabase db push                  # new migrations only
npx supabase functions deploy
npm run build && deploy
```

The service worker cache name is a hash of the build, so users receive the new shell on the next load and are prompted to refresh.

## 7. Rollback

- Frontend: redeploy the previous `dist/` (the SW hash changes back, clients refresh).
- Database: migrations are forward-only; restore from a Supabase backup or point-in-time recovery for destructive regressions.
- Functions: `supabase functions deploy` of the previous commit.

## 8. Importing the roster

```sh
mkdir -p private/athlete-imports          # git-ignored; the script refuses files outside it
# roster.json: [{ "email": "...", "full_name_en": "...", "full_name_ar": "...", "gender": "male|female", "athlete_number": "optional" }]
node scripts/import-athletes.mjs private/athlete-imports/roster.json            # dry run: validation + counts only
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/import-athletes.mjs private/athlete-imports/roster.json --apply --batch=<uuid>
```

`--apply` calls the transactional RPC `admin_import_athlete_batch` with the batch id as the idempotency key and verifies the applied count. Athlete exports never enter Git: the hygiene scanner rejects them.


## Why `--include-roles` is required on a fresh install

Three migrations (`20260717113520`, `20260717113616`, `20260928112312`) reference the `sandbox_exec` database role, which `supabase/roles.sql` creates. The Supabase CLI applies `roles.sql` automatically on `supabase db reset` (local), but a remote `supabase db push` only does so with `--include-roles`. Without it, `db push` stops at `20260717113520` with `role "sandbox_exec" does not exist`. The role is `nologin`, `nosuperuser`, `nocreaterole`, `noinherit`, `nobypassrls`; it exists only to hold the sandbox grants.

The isolated replay used for release verification (`docs/TESTING.md`) preloads `supabase/roles.sql`, so it passes this point; on a real project the role must still exist before migration `20260717113520` is pushed — hence `--include-roles` (or `supabase db reset` locally).
