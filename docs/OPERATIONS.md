# Organizer runbook

The attendee-facing flow is: **get invited → activate → onboard → find the tournament → register / join a team → follow fixtures → RSVP → check in with QR → follow live scores → podium.** This page covers what the organizer does at each step. All admin screens live under `/admin` and require `user_roles.role = 'admin'`.

## 1. Season setup

1. **Roster** — import everyone who may participate (`scripts/import-athletes.mjs`, see docs/DEPLOYMENT.md §8) with name (ar/en) and gender; gender drives divisions.
2. **Sports & rules** — `public.sports` and `private.sport_registration_rules` hold the catalogue (9 sports). Rule sets (`rules_code`, `rules_version`) define team size, squad min/max, football positions, heats, etc. Change them through migrations, not the UI, so every environment stays reproducible.
3. **Tournaments** — `/admin/tournaments` → create: name (ar/en), description, sport, division (men/women), format (team / individual; groups, knockout, league), team size and squad bounds, registration window, venue and map pin, prizes. The **catalogue lifecycle** helper can split a mixed tournament into men's/women's copies (`supabase/operations/split_tournaments_by_gender.sql`).

## 2. Registration window

- Open registration from the tournament card (`registration_open`); the deadline and roster lock are enforced by policy (`FAWZ_REGISTRATION_CLOSED`, `FAWZ_DEADLINE_PASSED`, `FAWZ_ROSTER_LOCKED`).
- Captains create a team and invite eligible roster players (`team_invites`); football rosters must satisfy the position contract before they are *complete* (`FAWZ_COMPLETE_ROSTER_REQUIRED`).
- Unattached players appear in the **free-agent market**; admins can form balanced teams from it (`admin_form_free_agent_teams`).
- Export the current roster/teams: `/admin/tournaments` → *Export roster* (`.xlsx`).

## 3. Fixtures

1. **Draw** — `/admin` → tournament → *Fixtures*: choose stage (groups / knockout), seeding pots, double-elim toggle, seed string (defaults to `draw-<date>`), preview, publish. Publishing writes `fixture_draws` + `tournament_matches` atomically; republishing unstarted fixtures is allowed, started matches block it (`FAWZ_DEPENDENT_MATCH_STARTED`).
2. **Logistics** — *Draft schedule*: assign venues and times per round; the scheduler guards against double-booking and keeps matches inside the tournament window (`shift_schedule_on_tournament_dates`, `keep_match_window_in_sync`).
3. **Publish** — fixtures become visible to players with venue, time (shown in the instance timezone) and an *Add to calendar* (`.ics`) action.
4. **Export** — *Export schedule* (`.xlsx`).

## 4. Match day

- **Live console** — `/tournaments/:id/match/:matchId` (admin): `scheduled → live → final`; score events, lineup publication, attendance window open/close. Corrections after the final require a reason and are kept in `match_result_history`.
- **QR check-in** — attendees open their QR badge (`/tournaments/:id/match/:matchId/check-in`); the badge is a signed, short-lived token from `issue-qr-token`. Open *Scanner* on an admin device, scan, the server verifies signature + expiry + replay counter (`match-check-in`) and the attendance counter updates live.
- **MVP / podium** — record MVP and the top three; the podium strip appears on the tournament page; `tournament_awards` and `tournament_rankings` feed season standings.

## 5. Communication

- **Announcements** — `/admin/notifications`: enter Arabic and English copy, choose type and priority, then review the draft. **Send to All** inserts an inbox announcement and requests Web Push via the configured trigger. This composer does not send email.
- **Reminders** — use Add to calendar for a 15-minute alert in a compatible calendar, or send an update from Notifications. Automatic kickoff broadcasts are not enabled.
- **Test push** — enable notifications in the player inbox. Check the [push runbook](DEPLOYMENT.md#vapid-keys-push) on a test-only installation; do not use the broadcast button as a personal test.

### Tournament email

`send-tournament-announcements` is a separate **server-to-server** job for personalized tournament email. It is not the organizer’s **Send to All** button. Schedule it from a trusted server only. Keep gateway JWT verification enabled and use the configured service-role JWT as the bearer. A user session, including an organizer session, is not the scheduler credential.

Start with a POST containing `{"dry_run":true}` in an isolated test project. Confirm the recipient summary and sender settings before enabling an actual run. Do not schedule a live run with a blank body. Review the dispatch identifier when preparing a new announcement cycle to avoid repeating a previous run. If the gateway rejects the configured key, check your project’s JWT settings rather than disabling verification. Never embed this credential in the PWA.

## 6. After the tournament

- Finalize (`admin_finalize_tournament`): locks results, computes standings/rankings, archives the tournament.
- Tie-breaks needing human judgment surface in the admin console (`FAWZ_TIE_REQUIRES_RESOLUTION` → `admin_resolve_tiebreak`).
- Operations SQL in `supabase/operations/` covers one-off maintenance (gender split with maintenance mode, bowling retirement, rolling back a split, clearing dummy data). Run them with `psql` against the project database after a backup.

## Error codes you will meet

| Code | Meaning | Fix |
|---|---|---|
| `FAWZ_REGISTRATION_CLOSED` / `FAWZ_DEADLINE_PASSED` | Window closed | Open registration or extend the deadline |
| `FAWZ_ROSTER_LOCKED` | Rosters frozen | Unlock from tournament settings |
| `FAWZ_COMPLETE_ROSTER_REQUIRED` / `FAWZ_FOOTBALL_*` | Football contract unmet | Fill positions (incl. goalkeeper) within squad bounds |
| `FAWZ_TEAM_FULL` / `FAWZ_TOURNAMENT_FULL` | Capacity reached | Raise caps or form another team |
| `FAWZ_INVALID_TRANSITION` / `FAWZ_DEPENDENT_MATCH_STARTED` | State machine | Follow scheduled → live → final; don't republish started draws |
| `FAWZ_STALE_VERSION` | Optimistic-lock mismatch | Reload and retry |
| `FAWZ_FORBIDDEN` / `FAWZ_CAPTAIN_REQUIRED` | Role check | Admin or captain must perform the action |
| `FAWZ_RELEASE_MAINTENANCE` | Maintenance mode on | `exit_gender_split_maintenance.sql` / turn the flag off |
| `SSO_DOMAIN_NOT_ALLOWED` | Provider domain not allow-listed | Add the domain to `public.sso_allowed_domains` |
