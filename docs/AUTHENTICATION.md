# Authentication & single sign-on

[Back to Fawz](../README.md) · [Provider reference](#single-sign-on) · [Check a deployment](#verify-a-sign-in)

Players and captains use the same sign-in screen. Their team assignments live in Fawz.

## Compare sign-in modes

<p align="center">
  <a href="assets/screens/phone-login-en.png"><img src="assets/screens/phone-login-en.png" alt="Email, password and code sign-in options" width="241"></a>
  <a href="assets/screens/sso-mixed-en-390.png"><img src="assets/screens/sso-mixed-en-390.png" alt="Google, Microsoft and Okta next to email sign-in" width="241"></a>
  <a href="assets/screens/sso-only-en-390.png"><img src="assets/screens/sso-only-en-390.png" alt="Club SSO and the SAML email prompt" width="241"></a>
</p>
<p align="center"><sub><b>1</b> Sign in with email &nbsp; · &nbsp; <b>2</b> Google, Microsoft and Okta &nbsp; · &nbsp; <b>3</b> Club SSO asks for an email domain</sub></p>

Each screenshot is from a separate production build at `/login` in a 390 px Chromium viewport. No session was created. See the [360 px mixed layout](assets/screens/sso-mixed-ar-360.png) and [360 px provider-only layout](assets/screens/sso-only-ar-360.png) in Arabic.

### Two URLs for OAuth and OpenID Connect

| Destination | Set it in | Value |
| --- | --- | --- |
| Provider → Supabase | Your provider’s web application | The callback shown in Supabase, normally `https://<project-ref>.supabase.co/auth/v1/callback` |
| Supabase → Fawz | Supabase Auth → URL Configuration → Redirect URLs | `https://club.example.org/auth/callback` (replace the example origin) |
| Local return | The development project’s Redirect URLs | `http://localhost:8080/auth/callback` if that is your actual Vite origin |

The provider returns to **Supabase**. Supabase then returns to **your app**. Match scheme, host, port and path exactly. Register the appropriate production Site URL separately. Use the callback shown by your project if you have a custom domain.

For [Microsoft Entra ID](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure), choose Azure in Supabase and request the `email` scope. For a single-tenant app, the Azure Tenant URL is `https://login.microsoftonline.com/<tenant-id>`, not the OpenID discovery document. For [custom OIDC](https://supabase.com/docs/guides/auth/custom-oauth-providers), use the exact registered identifier, such as `custom:okta`. An OAuth domain hint does not enforce admission.

For **SAML**, use the metadata, entity ID and ACS URL supplied for the Supabase connection, not the OAuth redirect URI. The shared ACS URL normally ends in `/auth/v1/sso/saml/acs`. A connection-specific URL can differ. Confirm [SAML availability and endpoints](https://supabase.com/docs/guides/auth/enterprise-sso/auth-sso-saml) before enabling this mode.

### Reproduce the screens

First configure the [project and browser keys](DEPLOYMENT.md). The examples below are **alternative** sets of public Vite values. Replace the previous set rather than appending both. Put client secrets in Supabase, never in a `VITE_` variable. Restart `npm run dev` after changes; for a deployed site, rebuild and serve the new `dist/`.

**1 · Email sign-in.** Leave provider settings and the provider-only flag unset. Check that the password form is visible before making any changes.

**2 · Add a provider and keep the password form.** Enable the named providers in Supabase, then put these settings in `.env.local`. Remove providers you have not registered.

```dotenv
VITE_AUTH_PROVIDERS=google,azure,custom:okta:Okta
VITE_AUTH_SCOPES="openid email profile"
VITE_AUTH_PASSWORD_DISABLED=false
```

**3 · Show only the configured provider.** The third view opens the club email prompt. It stops before sending a SAML request. For a specific SAML connection, replace `saml:Club SSO` with `saml-id:<provider UUID>:Club SSO`.

```dotenv
VITE_AUTH_PROVIDERS="saml:Club SSO"
VITE_AUTH_PASSWORD_DISABLED=true
```

> **Keep a recovery path.** Verify sign-in in a separate browser before enabling `VITE_AUTH_PASSWORD_DISABLED`. Hiding the password form is a frontend setting, not an authentication policy. To restore the form, set the flag to `false` and rebuild. Check the server’s email policy separately.

## Verify a sign-in

1. Start with a test account in a non-production project. Confirm the provider returns to `/auth/callback` on the intended origin. Reload the app and verify the authenticated destination.
2. Check an ordinary player, a captain and an organizer separately. Confirm that the club’s actual sign-up policy applies; a Google domain hint is not a restriction.
3. Cancel at the provider. Check that the app gives the user a way to retry. Then check a disallowed account against your configured policy and confirm that it cannot reach protected data.
4. Sign out and reopen a role-specific page. Check that it requires sign-in again. For an installed app, repeat the test after reopening it from the home screen.

Run the local sign-in checks after installing dependencies:

```sh
npm test -- --run src/lib/sso.test.ts src/pages/LoginPage.test.tsx src/pages/AuthCallbackPage.test.tsx src/contexts/AuthContext.test.tsx
```

These checks use local test doubles. They do not validate a production tenant, its policy or provider-issued credentials.

---

Fawz uses **Supabase Auth** end to end. The browser client is created with the PKCE flow and `detectSessionInUrl: false`; credentials that arrive by URL are consumed only by the explicit callback pages.

## Sign-in methods

| Method | Entry point | Notes |
|---|---|---|
| **Invite / activation link** | `/signup` → `functions/request-signup` | The email must exist in `public.invited_guests` (the roster) **or** its domain must be in `public.signup_allowed_domains`. The endpoint responds with the same anonymous message whether or not the email is eligible. |
| **Password** | `/login` | `supabase.auth.signInWithPassword`; `must_change_password` routes to `/set-password`. |
| **Email OTP (one-time code)** | `/login-code` → `functions/verify-login-otp` | Admins generate codes for a user (`admin-generate-otp`); the code is reserved and consumed atomically. |
| **Magic link** | email → `/auth/continue` | The user confirms before the link is used (`LegacyAuthContinuePage`). |
| **Recovery / forgot password** | `/forgot-password` → `functions/request-password-reset` → `/reset-password` | Same roster eligibility as sign-up. |
| **Admin recovery** | `admin-generate-activation-link`, `admin-set-temp-password`, `admin-create-user` | Admin-only (`requireAdmin`); temporary passwords are derived with HMAC from `QR_TOKEN_SIGNING_SECRET`-independent secrets and follow the `Fawz-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-0000` format. |
| **SSO — OAuth / OIDC / SAML** | `/login` → `/auth/callback` | See below. |

### First-login provisioning

`public.handle_new_user()` (trigger `after insert on auth.users`) creates the `public.profiles` row, pre-filling name/gender/athlete number from the roster when the email matches, and records `profiles.auth_provider`. Onboarding (`/onboarding`) collects anything still missing.

## Single sign-on

Fawz supports every sign-in method Supabase Auth exposes through one configuration line. Three kinds of provider exist, and they map to exactly two Supabase client calls:

| Kind | Token | Supabase client call | Use it for |
|---|---|---|---|
| **Built-in OAuth / OIDC** | `google`, `azure` (alias `microsoft`), `keycloak`, `github`, `gitlab`, `apple`, `facebook`, `bitbucket`, `discord`, `figma`, `kakao`, `linkedin`, `linkedin_oidc`, `notion`, `slack`, `slack_oidc`, `spotify`, `twitch`, `twitter`, `x`, `workos`, `zoom`, `fly` | `signInWithOAuth({ provider })` | Providers Supabase ships with. |
| **Custom OIDC / OAuth 2** | `custom:<id>` | `signInWithOAuth({ provider: 'custom:<id>' })` | Any other IdP — Okta, Auth0, an Entra "custom" app, a self-hosted OIDC server. Created in the dashboard as a **Custom** provider; the identifier must start with `custom:`. |
| **SAML 2.0** | `saml` (by e-mail domain) or `saml-id:<provider UUID>` | `signInWithSSO({ domain })` / `signInWithSSO({ providerId })` | Enterprise IdPs that only speak SAML. |

Fawz **drops unknown built-in IDs** while parsing `VITE_AUTH_PROVIDERS` (`src/lib/sso.ts`). A syntactically valid custom ID still needs a matching registration. There is no OIDC-by-provider-UUID flow in Supabase; a UUID addresses a SAML connection, which is why that token is spelled `saml-id:`.

### Prerequisites and costs

- A Supabase project on any plan for built-in and custom OAuth/OIDC providers (configured in the dashboard; check your plan for limits).
- **SAML 2.0 is disabled by default and requires a paid Supabase plan** (documented by Supabase as *Pro and above* at the time of writing — confirm on the pricing page). Enable it under Authentication → Providers → SAML 2.0.
- An OAuth client (client ID + secret) at each provider, with the callback URL below.
- Client secrets live only in Supabase; the browser only ever sends the provider identifier.

### 1. Configure the provider in Supabase

Dashboard → **Authentication → Providers** (→ **Custom Providers → New Provider** for OIDC IdPs; → **SAML 2.0** for SAML). For every OAuth/OIDC provider, set the provider's redirect / callback URL to:

```
https://<project-ref>.supabase.co/auth/v1/callback
```

| Token | Dashboard fields |
|---|---|
| `google` | Client ID / secret. Set the OAuth consent screen to *Internal* for Workspace-only accounts. |
| `azure` (`microsoft`) | Configure the client and tenant URL. Request the `email` scope as shown above. |
| `keycloak` | Realm URL, confidential client. Pass `VITE_AUTH_SCOPES=openid`. |
| `custom:okta` | Okta URL, client ID / secret (OIDC web app) — Okta is **not** a Supabase built-in; it is a Custom provider. |
| `saml` / `saml-id:<uuid>` | Use the connection metadata and ACS from Supabase. Give your IdP the correct entity ID and ACS URL; use the IdP metadata and registered domains to configure the connection. |

### 2. Declare the buttons

```dotenv
# .env (public values only — rebuild/redeploy after changing)
VITE_AUTH_PROVIDERS=google,azure:Microsoft,keycloak,custom:okta:Okta,saml:Staff SSO
# Optional
VITE_AUTH_SCOPES="openid email profile"
# VITE_AUTH_QUERY_PARAMS="hd=example.org|prompt=select_account"
VITE_AUTH_PASSWORD_DISABLED=false   # true = SSO-only (hides the password form and sign-up link)
```

Grammar: comma-separated `<provider>[:<Label>]`, `custom:<id>[:<Label>]`, `saml[:<Label>]`, `saml-id:<provider UUID>[:<Label>]`. Labels are button text.

### 3. What the browser does

1. `AuthProvider.signInWithProvider(entry, samlEmail?)` calls `signInWithOAuth` / `signInWithSSO` with `redirectTo = <app-origin>/auth/callback` (plus optional `scopes` / `queryParams` for OAuth only).
2. For `saml` the UI first asks for the **work e-mail** and sends only its domain.
3. Supabase authenticates, then redirects to `/auth/callback?code=…` (PKCE) or `/auth/callback?error=…&error_description=…`.
4. `AuthCallbackPage` reuses an existing session if one exists, otherwise exchanges the code **once**, commits it through the same *auth entry* handle the password flow uses, and navigates to `/home`. Errors render with a link back to sign-in.

Add `https://<your-app-origin>/auth/callback` to **Authentication → URL Configuration → Redirect URLs** as well.

### 4. Role assignment after SSO

- The `handle_new_user` trigger creates the `profiles` row from `user_metadata` (name, avatar), records `profiles.auth_provider`, and inserts the base role.
- **Admin** is never granted by a provider claim. Make an organizer an admin the same way as for password users: `insert into public.user_roles (user_id, role) values ('<user-uuid>', 'admin');`
- Captains and managers are per team (`tournament_teams.captain_user_id`, `tournament_participants.team_role`), assigned by organizers — not by the IdP.

### 5. Enforce who may sign in — server side

While `public.sso_allowed_domains` is **empty**, every provider sign-in is accepted (opt-in). Add rows to enforce:

```sql
insert into public.sso_allowed_domains (domain) values ('example.com');   -- only this domain
-- insert into public.sso_allowed_domains (domain) values ('*');          -- any domain (explicit)
delete from public.sso_allowed_domains;                                   -- back to opt-in
```

The trigger on `auth.users` raises `SSO_DOMAIN_NOT_ALLOWED` for provider users outside the allow-list, so the account is never created. Password, invite and OTP flows are never affected.

### 6. Failures and troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| No SSO buttons rendered | `VITE_AUTH_PROVIDERS` empty, or every token was dropped as unknown | Check the token against the table above (e.g. `okta` alone is dropped — use `custom:okta`). Rebuild: the list is read at build time. |
| Button shows, click does nothing; console shows `Provider is not enabled` | Provider disabled in the dashboard | Enable it under Authentication → Providers. |
| `redirect_uri_mismatch` / `Invalid redirect URL` at the IdP or Supabase | Callback URL not registered | IdP side: `https://<project-ref>.supabase.co/auth/v1/callback`. Supabase side: add `https://<app-origin>/auth/callback` to Redirect URLs. |
| Redirected to `/auth/callback?error=access_denied` | User cancelled, or the IdP denied the client | Shown on the callback page with the provider's description; nothing is created. |
| Callback shows `Code expired` / `invalid request: both auth code and code verifier should be present` | The `code` was already spent (double mount, prefetch) or the verifier was lost (storage cleared, different browser) | Start again from the login page; the page never spends a code twice and prefers an existing session. |
| Sign-in succeeds at the IdP but no account is created, `SSO_DOMAIN_NOT_ALLOWED` in logs | Domain allow-list | Add the domain to `public.sso_allowed_domains`. |
| SAML button asks for e-mail, then `SSO_DOMAIN_REQUIRED` | No domain in the typed e-mail | Enter a full work address. |
| `signInWithSSO` returns `sso_provider_not_found` / `sso_domain_not_found` | No SAML connection for that domain / UUID | Register the IdP with `supabase sso add` or use the right UUID. |
| SAML option missing in the dashboard | Plan does not include SAML 2.0 | Upgrade or use a custom OIDC provider instead. |

### Honest limits

- Supabase (not Fawz) gates **SAML 2.0** behind a paid plan; built-in and custom OAuth/OIDC providers are dashboard-configured.
- Google's `hd` query parameter is a *hint*; only the allow-list above enforces the domain.
- Supabase does not automatically link a provider identity to an existing password account; the user ends up with the provider identity (profile created by the trigger).
- **What is tested**: the provider grammar, the mapping to `signInWithOAuth` / `signInWithSSO` (including the callback target, scopes and query params), the login page with providers enabled, disabled and SSO-only, and the callback page's success and error paths — contract tests against `@supabase/auth-js` typings (`src/lib/sso.test.ts`, `src/contexts/AuthContext.test.tsx`, `src/pages/LoginPage.test.tsx`, `src/pages/AuthCallbackPage.test.tsx`). **What is not**: a live login against Google, Microsoft, Keycloak, Okta or a SAML IdP. A passing mock is not proof of a live IdP.

## Authentication email (Supabase "Send Email" hook)

Fawz ships its own mailer so emails carry the product's identity and the provider is replaceable:

1. **Authentication → Auth Hooks → Send Email** → HTTPS → `https://<project-ref>.supabase.co/functions/v1/auth-email-hook` → *Generate Secret*.
2. Store it as `SEND_EMAIL_HOOK_SECRET` (`supabase secrets set --env-file supabase/functions/.env`).
3. Set `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` (+ verified sending domain), or `EMAIL_PROVIDER=console` for local development.

The hook verifies the Standard-Webhooks signature (`webhook-*` headers, 5-minute tolerance), accepts both `email` and `email_data` payload shapes, renders the React Email template for the action, and sends through `_shared/email/transport.ts`. Signup, invite, magic link and recovery use the app's scanner-safe links (`/auth/continue?…`); email changes use Supabase's verify endpoint; reauthentication shows the OTP. A failed send returns 5xx so Supabase falls back to its built-in mailer instead of dropping the email.

Suppressed addresses (`public.suppressed_emails`, filled by `handle-email-events` from Resend's `email.bounced` / `email.complained` / `suppression.added` webhooks) are skipped by both the hook and transactional mail.

## Security notes

- Redirect targets from the browser are validated against `ALLOWED_REDIRECT_ORIGINS` (+ `SITE_URL`, + local dev origins when the site is local) before any auth email is sent.
- Service-role keys are read only inside Edge Functions (`EDGE_SERVICE_ROLE_KEY` or `SUPABASE_SERVICE_ROLE_KEY`); the browser gets the publishable key only.
- `supabase/config.toml` declares the `verify_jwt` mode of every function; `src/test/release-config.test.ts` fails if a function is added without an explicit entry.
