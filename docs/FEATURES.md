# Feature catalog

Every feature in Fawz, by role: where it lives, how to use it, what it needs, where the code and tests are, and — honestly — how far it has been verified. Start here before the README's summary; this file is the map.

**Status legend** (used in the last column of every table)

| Mark | Meaning |
|---|---|
| ✅ **tested** | Covered by an automated test in this repository (unit, component, contract or Playwright) that can be run locally. See [Testing](TESTING.md) for requirements. |
| 🧪 **fixture-rendered** | Rendered through the real route with synthetic data (`npm run fixtures:dev`) and inspected visually for the README. Not an end-to-end proof. |
| ⚠️ **needs a live system** | Not exercised in CI: needs a Supabase stack, a real identity provider, a mail provider, a physical device or a camera. Verify manually using the linked runbook. |

**Roles** (how the app decides what you may do)

| Role | Where it comes from | What it unlocks |
|---|---|---|
| **Player / attendee** | A signed-up user in `auth.users` with a `profiles` row (`get_my_profile`). Invitation-only: the e-mail must exist in `invited_guests` or an allowed domain. | Everything under *For everyone*, team registration, free-agent market, QR code, notifications. |
| **Captain / manager** | `tournament_teams.captain_user_id` / `owner_user_id`, or `tournament_participants.team_role in ('coach','manager')`. | Roster management, lineups, invites for their team. |
| **Organizer / admin** | `user_roles.role = 'admin'`, read through the `has_role` RPC into `AuthContext.isAdmin`; `AdminRoute` guards `/admin/*`. | Tournament setup, fixtures, live console, scanner, announcements, exports. |
| **System** | Supabase Auth, Row-Level Security, `SECURITY DEFINER` RPCs, Edge Functions, pg_cron. | Rules that must hold regardless of the UI. |

Contents: [For everyone](#1-for-everyone) · [Registration & rosters](#2-registration--rosters) · [Fixtures, live ops & results](#3-fixtures-live-ops--results) · [QR attendance](#4-qr-attendance) · [Notifications](#5-notifications) · [Email](#6-email) · [Authentication & SSO](#7-authentication--single-sign-on) · [Organizer console](#8-organizer-console) · [PWA](#9-pwa) · [Platform & security](#10-platform--security) · [Edge Function authorization](#edge-function-authorization) · [Known limitations](#known-limitations)

---

## 1. For everyone

| Feature | Route | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Splash & language | `/` | Landing with sign-in CTA; the EN/عربي switch persists in `localStorage` (`fawz-lang`) and flips `dir` on `<html>`. | — | `src/pages/SplashPage.tsx`, `src/contexts/LanguageContext.tsx` | `tests/e2e/smoke.spec.ts` (direction toggles) | ✅ 🧪 |
| Home feed | `/home` | Filter by live, today, upcoming or results. Jump to your live or next match, add it to a calendar, open Maps or go to your competition. Retry failed loads without leaving the page. | signed-in | `src/pages/HomePage.tsx`, `fetchMatchFeed` in `src/features/tournament/api/queries.ts` | — | 🧪 `home-en.png` |
| Tournament catalogue | `/tournaments` | Every tournament with sport, division, status and registration window. | signed-in | `src/pages/TournamentsListPage.tsx` | `TournamentsListPage.test.tsx` | ✅ |
| Tournament page | `/tournaments/:id` | Tabs: **Overview** (register, live matches, podium), **Matches** (filter: live / today / upcoming / completed), **Bracket**, **Standings**, **Teams**, **Free agents**. | signed-in | `src/pages/TournamentDetailPage.tsx`, `BracketView.tsx`, `MatchRow.tsx` | `TournamentDetailPage.test.tsx`, `PrizePodium.test.tsx`, `RegisterPanel.test.tsx` | ✅ 🧪 `tournament-bracket-en.png`, `tournament-standings-ar.png` |
| Match page | `/tournaments/:id/match/:matchId` | Score, status, clock, venue; tabs: Summary, Lineup, Events, Stats; RSVP (going / interested / can't make it). | signed-in | `src/pages/MatchDetailPage.tsx`, `MatchLineupView.tsx`, `matchStats.ts` | `MatchLineupView.test.tsx`, `matchStats.test.ts` | ✅ 🧪 `match-live-en.png`, `match-live-ar.png` |
| Player profiles & peers | `/players/:id`, `/peers` | Public profile card (position, skill level); directory of participants to find teammates. | signed-in | `src/pages/PlayerProfilePage.tsx`, `PeersPage.tsx` | `PeersPage.test.tsx` | ✅ |
| My profile & QR | `/profile` | Name, sports positions, link to the inbox, and the rotating attendance QR (see §4). | signed-in | `src/pages/ProfilePage.tsx`, `src/components/QRBadge.tsx` | `ProfilePage.test.tsx` | ✅ 🧪 `my-qr-ar.png` |
| Memories (shared photos) | `/memories` | Photos uploaded during tournaments (`match_photos`, storage bucket `match-photos`). | signed-in, storage policies | `src/pages/MemoriesPage.tsx` | — | ⚠️ upload path untested |
| More | `/more` | Links to QR, catalogue, peers, memories, notifications settings, admin console (admins), sign out. | signed-in | `src/pages/MorePage.tsx` | — | 🧪 |

## 2. Registration & rosters

| Feature | Route / entry | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Invited sign-up | `/signup` → `request-signup` | E-mail must be in `invited_guests` or match `signup_allowed_domains`; creates the auth user and profile. | `request-signup` deployed | `src/pages/SignupPage.tsx`, `supabase/functions/request-signup/` | `request-signup/logic.test.ts` | ✅ logic · ⚠️ live |
| Invitation & activation | e-mail link → `/auth/continue`, `/set-password` | Admin generates an activation link or temporary password; the guest sets a password. | auth hook + mail | `LegacyAuthContinuePage.tsx`, `SetPasswordPage.tsx`, `admin-generate-activation-link`, `admin-set-temp-password` | `LegacyAuthContinuePage.test.tsx`, `SetPasswordPage.test.tsx`, `admin-set-temp-password/logic.test.ts` | ✅ · ⚠️ mail delivery |
| Division (gender) onboarding | banner on tournament page | A player without a division picks Men/Women once; `registration_policy` and `gender_division` are then enforced server-side. | — | `src/components/DivisionRequiredBanner.tsx` | — | 🧪 |
| Register a team / join as free agent / individual | Overview tab → `RegisterPanel` | Actions come from the `get_registration_state` RPC (`allowed_actions`), never from the UI alone. | — | `RegisterPanel.tsx`, `registrationCommands.ts` | `RegisterPanel.test.tsx`, `registrationCommands.test.ts`, `registrationQueries.test.ts` | ✅ |
| Roster building | Teams tab → team sheet | Captains add eligible players; football enforces a roster contract (positions, squad min/max, a goalkeeper). | — | `TeamDetailSheet.tsx`, `CaptainRosterManager.tsx`, `FootballRosterBuilder.tsx`, `FootballRosterManager.tsx` | `TeamDetailSheet.test.tsx`, `CaptainRosterManager.test.tsx`, `FootballRosterBuilder.test.tsx`, `FootballRosterManager.test.tsx` | ✅ 🧪 `captain-roster-en.png` |
| Team invites & free-agent market | Teams tab, `/tournaments/:id/free-agents` | Invite a free agent (`team_invites`), accept/decline; free agents list themselves. | — | `TeamBuilderSheet.tsx`, `FreeAgentMarketplace.tsx`, `FreeAgentsPage.tsx` | `TeamBuilderSheet.test.tsx` | ✅ partly · ⚠️ marketplace UI untested |
| Roster lock | server-side | When `roster_locked` the RPCs reject changes; the UI reflects it. | — | migrations (`FAWZ_*` codes) | pgTAP suites | ⚠️ Full Supabase suite not run here |

## 3. Fixtures, live ops & results

| Feature | Route / entry | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Tournament setup | `/admin/tournaments` → workspace | Create a tournament from the sport catalogue (`get_admin_sport_tournament_capabilities`), set division, policy, max teams, venues, registration window. | admin | `AdminTournaments.tsx`, `TournamentSettingsForm.tsx`, `TournamentReadinessPanel.tsx` | `AdminTournaments.test.tsx`, `TournamentReadinessPanel.test.tsx` | ✅ 🧪 `organizer-tournaments-en.png` |
| Seeded fixture draw | workspace → Fixtures | Preview a draw (groups, pots, knockout) and publish it; `fixture_draw_logistics` keeps a revision log. | admin | `FixtureControls.tsx`, `fixtureCommands.ts` | `FixtureControls.test.tsx`, `fixtureCommands.test.ts` | ✅ |
| Draft schedule | workspace → Fixtures | Propose draft kickoff times separately from published times, with concurrency guards (`admin_save_draft_logistics`). | admin | `DraftMatchScheduler.tsx` | — | ⚠️ interaction untested |
| Live match console | workspace → Matches | Start a match, record scores/events, correct a result with audit history (`result_revision`), set MVP. | admin | `MatchOperationsPanel.tsx`, `useAdminMatchWorkspace.ts`, `commands.ts` | `MatchOperationsPanel.test.tsx`, `commands.test.ts`, `matchQueries.test.ts` | ✅ |
| Standings | Standings tab / workspace | `get_tournament_standings` returns ranked rows with qualification bands and tie-break status. | — | `standingsQueries.ts` | `standingsQueries.test.ts` | ✅ 🧪 `tournament-standings-ar.png` |
| Bowling heats | Matches tab / workspace → Heats | Heats, entries and submitted results. | — | `BowlingHeatsView.tsx`, `BowlingHeatsPanel.tsx`, `bowlingHeats.ts` | — | ⚠️ UI untested |
| Awards & podium | Overview tab | Champion, runner-up, third place shown as a podium. | admin enters awards | `PrizePodium.tsx`, `AwardsStrip.tsx` | `PrizePodium.test.tsx` | ✅ |
| Reschedule & logistics | Match page | Venue, address, coordinates, notes; the match page shows a map link and calendar export. | — | `MatchLogistics.tsx` | — | ⚠️ |

## 4. QR attendance

| Feature | Route / entry | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Rotating player QR | `/profile` | The badge calls `issue-qr-token`, which signs a short-lived token (HMAC, `QR_TOKEN_SIGNING_SECRET` ≥ 32 bytes) bound to the user; it refreshes before expiry. | secret configured | `src/features/attendance/useQrToken.ts`, `api.ts`, `supabase/functions/issue-qr-token/`, `_shared/qr-token.ts` | `AthleteQrBadge.test.tsx` | ✅ component · 🧪 `my-qr-ar.png` · ⚠️ camera scan |
| Organizer scanner | `/tournaments/:id/match/:matchId/check-in` | Admin-only page: camera scanner (html5-qrcode) or QR image upload → `match-check-in` verifies signature and expiry, checks in, replay-protected by counters. Attendance counters and identified rows for admins. | admin, camera | `MatchCheckInPage.tsx`, `MatchAttendancePanel.tsx`, `QRScanner.tsx`, `supabase/functions/match-check-in/` | — | ⚠️ scanner and check-in logic untested in CI |

## 5. Notifications

| Feature | Route / entry | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| In-app inbox | `/notifications` | List, unread badge, mark one/all read (`notifications` + `notification_reads`). Deep links are restricted to app routes. | — | `src/pages/NotificationsPage.tsx` | `NotificationsPage.test.tsx` | ✅ 🧪 `inbox-ar.png` |
| Device permission | `/notifications` | Profile links here. Requests Web Push permission; explains when the browser blocks it. | — | `src/components/PushNotificationSettings.tsx` | `PushNotificationSettings.test.tsx` | ✅ |
| Web Push subscriptions | browser → `save-push-subscription` | Stores the subscription against the user (JWT required). | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `supabase/functions/save-push-subscription/`, `get-vapid-public-key/` | — | ⚠️ delivery untested |
| Kickoff reminders | Add to calendar | Exports a 15-minute display alert. The separate operator preview returns a count only. | Calendar client | `src/lib/calendar.ts` | Local calendar | Not scheduled Web Push |
| Announcements | `/admin/notifications` | Bilingual **Send to All** composer (type and priority). Inserting a notification triggers Web Push when configured. The separate tournament email function is not invoked by this form. | [VAPID and trigger settings](DEPLOYMENT.md#vapid-keys-push) | `src/pages/admin/AdminNotifications.tsx`, `supabase/functions/send-push-notification/` | — | 🧪 `organizer-notifications-en.png` · ⚠️ send untested |
| Notification click → deep link | service worker | `notificationclick` focuses or opens the app at the target route. | installed PWA | `public/sw.js`, `src/lib/serviceWorker.ts` | `release-config.test.ts` (contract strings) | ✅ contract · ⚠️ device |

## 6. Email

| Feature | Entry | How it works | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Auth mails (signup, invite, recovery, magic link, OTP) | Supabase **Send Email** hook | Supabase POSTs a Standard-Webhooks-signed payload; the hook verifies it, plans links from `SITE_URL`, renders a React Email template and sends. | `SEND_EMAIL_HOOK_SECRET`, provider | `supabase/functions/auth-email-hook/`, `_shared/email-templates/` | `authEmailHookContract.test.ts`, `auth-email-hook/urls.test.ts`, `_shared/email/transport.test.ts`, webhooks tests | ✅ contract · ⚠️ delivery |
| Transport | `_shared/email/transport.ts` | `EMAIL_PROVIDER=resend` (HTTP API) or `console` in development. | `RESEND_API_KEY` | `supabase/functions/_shared/email/` | `transport.test.ts` | ✅ |
| Bounce & complaint suppression | Resend webhook → `handle-email-events` | Verifies the Resend signature, records bounces/complaints and suppresses future sends. | `RESEND_WEBHOOK_SECRET` | `supabase/functions/handle-email-events/` | webhooks tests | ✅ contract · ⚠️ live |
| Template preview | `preview-transactional-email` | Operator tool: renders every template (gated by `PREVIEW_EMAIL_SECRET`). | secret | `supabase/functions/preview-transactional-email/` | — | ⚠️ |

## 7. Authentication & single sign-on

| Feature | Route / entry | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Password sign-in | `/login` | E-mail + password; `AuthProvider` restores the session on boot. | — | `src/pages/LoginPage.tsx`, `src/contexts/AuthContext.tsx` | `AuthContext.test.tsx`, `LoginPage.test.tsx` | ✅ |
| E-mail code (OTP) | `/login-code` → `verify-login-otp` | Request a code, verify it; reservation RPCs prevent double use. | auth hook | `LoginCodePage.tsx`, `EmailOtpPage.tsx`, `supabase/functions/verify-login-otp/` | `EmailOtpPage.test.tsx`, `verify-login-otp/logic.test.ts` | ✅ logic |
| Password reset & change | `/forgot-password`, `/reset-password`, `/set-password` | Reset request (`request-password-reset`, anonymous-safe), set a new password, forced change after a temporary password. | auth hook | `ResetPasswordPage.tsx`, `SetPasswordPage.tsx`, `complete-password-change/` | `ResetPasswordPage.test.tsx`, `SetPasswordPage.test.tsx`, `request-password-reset/logic.test.ts`, `complete-password-change/logic.test.ts` | ✅ |
| **Single sign-on** | `/login` buttons → `/auth/callback` | `VITE_AUTH_PROVIDERS` lists the buttons; `signInWithProvider` calls `signInWithOAuth` (built-ins and `custom:<id>` OIDC) or `signInWithSSO` (SAML by domain / provider UUID). The callback exchanges the PKCE code once and completes the auth entry. Server-side `sso_allowed_domains` can restrict domains. | dashboard provider config | `src/lib/sso.ts`, `src/contexts/AuthContext.tsx`, `src/pages/AuthCallbackPage.tsx`, migrations (`sso_allowed_domains` trigger) | `sso.test.ts`, `AuthContext.test.tsx`, `LoginPage.test.tsx`, `AuthCallbackPage.test.tsx` | ✅ contract · 🧪 `sso-login-en.png`, `sso-login-ar.png` · ⚠️ live IdP |

Step-by-step SSO setup, callback URLs, role assignment, failure modes, prerequisites and costs: [AUTHENTICATION.md → Single sign-on](AUTHENTICATION.md#single-sign-on).

## 8. Organizer console

| Feature | Route | How to use it | Needs | Source | Tests | Status |
|---|---|---|---|---|---|---|
| Overview dashboard | `/admin` | Counts: tournaments (open / in progress), live and scheduled matches, activated players and activation rate, notifications sent. | admin | `src/pages/admin/AdminDashboard.tsx` | — | 🧪 |
| Tournaments & workspace | `/admin/tournaments` | Index with exports; per-tournament workspace tabs: Overview, Registrations, Teams, Fixtures, Matches, Standings, Heats. | admin | `AdminTournaments.tsx`, `AdminTournamentWorkspace.tsx`, `RegistrationsPanel.tsx`, `RankingControls.tsx` | `AdminTournaments.test.tsx`, `AdminTournamentWorkspace.test.tsx` | ✅ 🧪 |
| Guests & players | `/admin/guests` | Invite a guest, activate, set division, roster counts (`admin_roster_counts`). | admin | `AdminGuests.tsx` | `AdminGuests.test.tsx` | ✅ |
| Announcements | `/admin/notifications` | See §5. | admin | `AdminNotifications.tsx` | — | 🧪 |
| Exports | `/admin/tournaments` buttons | Schedule workbook (`.xlsx`), teams & players workbook, calendar (`.ics`). | admin | `scheduleExport.ts`, `rosterExport.ts` | `scheduleExport.test.ts`, `rosterExport.test.ts` | ✅ |

## 9. PWA

| Feature | Where | How it works | Source | Tests | Status |
|---|---|---|---|---|---|
| Install | manifest + icons | `manifest.webmanifest`, maskable icon, `InstallAppSheet` explains Add to Home on iOS. | `public/manifest.webmanifest`, `src/components/InstallAppSheet.tsx` | `release-config.test.ts` | ✅ contract · ⚠️ device |
| Offline shell | service worker | `public/sw.js` is versioned at build (`scripts/inject-sw-manifest.mjs` hashes the assets); API calls are never cached; the offline page is served for navigations when the network is down. | `public/sw.js`, `public/offline.html`, `src/lib/serviceWorker.ts` | `release-config.test.ts`, `tests/e2e/release-smoke.spec.ts` | ✅ contract · 🧪 `offline.png` · ⚠️ device |
| Update prompt | `PwaUpdatePrompt` | A new service-worker version triggers an in-app "update" toast. | `src/components/PwaUpdatePrompt.tsx` | — | ⚠️ |

## 10. Platform & security

| Feature | Where | Notes | Source | Tests | Status |
|---|---|---|---|---|---|
| Row-Level Security | every table | Policies are per role; mutating RPCs are `SECURITY DEFINER` with explicit grants and raise `FAWZ_*` codes. | `supabase/migrations/` | 33 pgTAP suites in `supabase/tests/` | ✅ isolated replay: 123/123 migrations, 24 selected suites / 441 assertions green · ⚠️ full 33 need Docker (`npm run verify:db`) |
| Error codes | UI ↔ RPC | `FAWZ_<WHAT_WENT_WRONG>` mapped to bilingual messages in `errors.ts`. | `src/features/tournament/api/errors.ts` | `errors.test.ts` | ✅ |
| Redirect hygiene | Edge Functions | `sanitizeRedirectTo` only allows `ALLOWED_REDIRECT_ORIGINS` + known paths. | `_shared/admin-auth.ts` | — | ⚠️ |
| Repository hygiene | `scripts/check-repo-hygiene.mjs` | Blocks secrets, PII-shaped exports, non-placeholder e-mail addresses in SQL/fixtures. | script + `repo-hygiene.test.ts` | `repo-hygiene.test.ts` | ✅ |
| Accessibility contrast | `scripts/check-css-contrast.mjs` | WCAG AA on design-token pairs. | script | `npm run test:contrast` | ✅ |
| Release gate | `.github/workflows/release-verification.yml` | hygiene → contrast → typecheck → lint → test → build → e2e → audit. | workflow | `release-config.test.ts` | ✅ contract |

## Edge Function authorization

`verify_jwt = false` in `supabase/config.toml` means the gateway enforces nothing — the function must check its caller. What each function does today (read from source):

| Function | `verify_jwt` | Caller check in function | Public by design? |
|---|---|---|---|
| `admin-create-user` | false | Caller JWT → `user_roles.role = 'admin'`, else 403 | no |
| `admin-generate-activation-link` | false | `requireAdmin(req)` | no |
| `admin-generate-otp` | false | `requireAdmin(req)` | no |
| `admin-set-temp-password` | false | `requireAdmin(req)` | no |
| `auth-email-hook` | false | Standard-Webhooks signature (`SEND_EMAIL_HOOK_SECRET`) | Supabase only |
| `handle-email-events` | false | Standard-Webhooks signature (`RESEND_WEBHOOK_SECRET`) | Resend only |
| `complete-password-change` | false | Caller JWT → must be the target user | no |
| `invite-guest` | false | Caller JWT → `has_role('admin')`, else 403 | no |
| `issue-qr-token` | false | `authenticatedUserId(request)` (JWT), else 401 | no |
| `match-check-in` | false | Caller JWT (scanner must be an admin — see limitation below) | no |
| `save-push-subscription` | false | JWT → `getClaims`, stored for that user | no |
| `send-push-notification` | false | Internal trigger secret for a stored notice, or verified admin for a notice; authenticated users can target themselves via `test_self` | DB trigger / authenticated calls |
| `schedule-reminders` | **true** | Internal operator only | Read-only match preview |
| `send-tournament-announcements` | **true** | Server-only POST; exact service-role bearer required in the handler, including dry runs | [Scheduled tournament email](OPERATIONS.md#tournament-email) |
| `preview-transactional-email` | false | `PREVIEW_EMAIL_SECRET` bearer | operator |
| `request-password-reset` | false | anonymous-safe; generic response | yes (intended) |
| `request-signup` | false | anonymous-safe; generic response; invitation check in DB | yes (intended) |
| `verify-login-otp` | false | the e-mailed code is the credential | yes (intended) |
| `get-vapid-public-key` | false | public key only | yes (intended) |

## Known limitations


- **`match-check-in` verifies the caller's JWT but relies on the page being admin-only** (`can_scan` comes from `get_match_attendance_workspace`). The RPC enforces the scan scope server-side; the function itself does not re-check the role.
- **Not exercised in CI** (marked ⚠️ above): pgTAP suites, live SSO with a real IdP, mail delivery, Web Push delivery on a device, camera QR scanning, photo uploads. Each has a runbook in [DEPLOYMENT.md](DEPLOYMENT.md) / [OPERATIONS.md](OPERATIONS.md).
- **Fixture rendering is not a backend.** `fixtures/` proves the UI renders the real components over well-formed data; it proves nothing about RLS, RPCs or Edge Functions.
- **Maintenance status**: 1.0 is the cleaned release of a system that ran a real multi-sport program. It is not a hosted product; see [SECURITY.md](../SECURITY.md) for what is supported.
