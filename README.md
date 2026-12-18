<p align="center">
  <img src="docs/branding/masthead.svg" width="100%" alt="Fawz · Matchday desk">
</p>

<p align="center">
  <strong>Run the draw. Follow the match. See who advances.</strong><br>
  <span dir="rtl">من التسجيل إلى التتويج، تابع بطولتك من جوّالك.</span>
</p>

<p align="center">
  <a href="#features"><img src="docs/branding/badge-app.svg" height="24" alt="app: PWA"></a>
  <a href="README.ar.md"><img src="docs/branding/badge-ui.svg" height="24" alt="ui: AR + EN"></a>
  <a href="docs/ARCHITECTURE.md"><img src="docs/branding/badge-stack.svg" height="24" alt="stack: React 18"></a>
  <a href="#single-sign-on"><img src="docs/branding/badge-auth.svg" height="24" alt="auth: Supabase"></a>
  <a href="LICENSE"><img src="docs/branding/badge-code.svg" height="24" alt="code: MIT"></a>
</p>

<p align="center"><a href="#quick-start">Try Fawz</a> · <a href="#features">Features</a> · <a href="#screenshots">Screenshots</a> · <a href="#single-sign-on">SSO</a> · <a href="#self-hosting">Self-host</a> · <a href="docs/OPERATIONS.md">Organizer guide</a> · <a href="README.ar.md">العربية</a></p>

**Fawz** is a self-hosted tournament manager for clubs and community leagues. Players can see when and where they play, captains can fill their rosters, and organizers can run a match from check-in to the final result. Install it from the browser or use it in a tab, in Arabic or English.

<p align="center">
  <a href="docs/assets/screens/phone-home-en.png"><img src="docs/assets/screens/phone-home-en.png" alt="Jump from your match to the map, calendar or live scores" width="248"></a>&ensp;
  <a href="docs/assets/screens/match-live-ar.png"><img src="docs/assets/screens/match-live-ar.png" alt="Check the score and venue in Arabic" width="248"></a>&ensp;
  <a href="docs/assets/screens/phone-tournament-bracket-en.png"><img src="docs/assets/screens/phone-tournament-bracket-en.png" alt="Trace a knockout match through Bracket" width="248"></a>
</p>
<p align="center"><sub><b>1</b> Find your next match &nbsp; · &nbsp; <b>2</b> Follow the final in Arabic &nbsp; · &nbsp; <b>3</b> Trace the knockout draw</sub></p>

*The Falcons lead the Wolves 2–1 in the 63rd minute. Real phone-layout browser captures, fictional teams. Click any screenshot to enlarge it.*

## Quick start

**Try the Autumn Football Cup without a backend.** Use Node.js 22 and npm.

```sh
git clone https://github.com/wa1939/fawz-play.git
cd fawz-play
npm ci
npm run fixtures:dev
```

[Open Match hub](http://127.0.0.1:4711/home?as=player) · [View the cup as captain](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain) · [Open the organizer desk](http://127.0.0.1:4711/admin?as=admin)

Select **Live → Falcons vs Wolves → Events**. The 58th-minute goal explains the score. Return to the cup and compare **Bracket** with **Standings**. The preview uses in-memory records and runs locally. [How the demo works](docs/TESTING.md#fixture-rendering-visual-qa-without-a-backend)

## Features

| Who | What they can do |
| --- | --- |
| **Players** | Browse by division and status, register solo or with a team, manage positions, find other players and use the free-agent market where the rules allow it. |
| **Captains** | Invite eligible players, fill required positions and check squad size before the roster locks. |
| **Following a game** | Switch between live, today, upcoming and completed fixtures. RSVP, open the venue in Maps, share a fixture or save it to a calendar. |
| **Organizers** | Import the roster, open registration, preview a seeded draw, set times and venues, publish fixtures and record results. |
| **Match-day staff** | With organizer access, check players in, record events, correct scores with a revision history and select an MVP. |

[Full feature catalog](docs/FEATURES.md) · [Registration rules](docs/FEATURES.md#2-registration--rosters) · [Match operations](docs/OPERATIONS.md#4-match-day)

### From registration to the first whistle

<p align="center">
  <a href="docs/assets/screens/competitions.png"><img src="docs/assets/screens/competitions.png" alt="Filter competitions by division and status" width="248"></a>&ensp;
  <a href="docs/assets/screens/phone-captain-roster-en.png"><img src="docs/assets/screens/phone-captain-roster-en.png" alt="Open Teams for captains and player counts" width="248"></a>&ensp;
  <a href="docs/assets/screens/my-qr-ar.png"><img src="docs/assets/screens/my-qr-ar.png" alt="Open the player QR in Profile — sample code only" width="248"></a>
</p>
<p align="center"><sub><b>1</b> Check open divisions &nbsp; · &nbsp; <b>2</b> Review captains and squad sizes &nbsp; · &nbsp; <b>3</b> Show the player QR</sub></p>

**A team entry is more than a name.** Registration rules vary by sport. A football squad must meet its position requirements, while individual entries and bowling heats have different workflows. Check the registration window and lock state before inviting a player.

**At the venue**, the player opens Profile for a rotating QR. An organizer scans it from the match check-in screen or uploads a QR image. The example code is not a usable ticket. [Check-in requirements](docs/FEATURES.md#4-qr-attendance)

### Follow a match and its result

<p align="center">
  <a href="docs/assets/screens/phone-match-lineup.png"><img src="docs/assets/screens/phone-match-lineup.png" alt="Open Lineup to see starters and positions" width="248"></a>&ensp;
  <a href="docs/assets/screens/match-events.png"><img src="docs/assets/screens/match-events.png" alt="Open Events to follow goals and cards" width="248"></a>&ensp;
  <a href="docs/assets/screens/phone-tournament-standings-ar.png"><img src="docs/assets/screens/phone-tournament-standings-ar.png" alt="Compare standings in Arabic" width="248"></a>
</p>
<p align="center"><sub><b>1</b> Starting players &nbsp; · &nbsp; <b>2</b> Goals and cards &nbsp; · &nbsp; <b>3</b> Standings in Arabic</sub></p>

Use the fixture workspace to prepare the schedule before publishing. During play, the match sheet brings together the score, clock, lineup, events and stats. After the final, review the podium, finalize the tournament and export schedules or rosters.

<details>
<summary><strong>On a bigger screen:</strong> the full draw and organizer workspace</summary>

<p align="center">
  <a href="docs/assets/screens/hero-bracket.png"><img src="docs/assets/screens/hero-bracket.png" alt="Follow the draw on a wide display" width="900"></a>
</p>

[Competition management](docs/assets/screens/organizer-tournaments-en.png) · [Player roster](docs/assets/screens/organizer-athletes.png) · [Match schedule](docs/assets/screens/fixtures-list.png)

</details>

## Keep players informed

<p align="center">
  <a href="docs/assets/screens/inbox-en.png"><img src="docs/assets/screens/inbox-en.png" alt="Enable device notifications or mark inbox items read" width="248"></a>&ensp;
  <a href="docs/assets/screens/phone-organizer-notifications-en.png"><img src="docs/assets/screens/phone-organizer-notifications-en.png" alt="Prepare a bilingual update — unsent" width="248"></a>&ensp;
  <a href="docs/assets/screens/inbox-ar.png"><img src="docs/assets/screens/inbox-ar.png" alt="Review unread notices in Arabic" width="248"></a>
</p>
<p align="center"><sub><b>1</b> Enable device alerts &nbsp; · &nbsp; <b>2</b> Draft a bilingual update &nbsp; · &nbsp; <b>3</b> Read notices in Arabic</sub></p>

- **Inbox and Web Push:** players opt in from Notifications. **Send to All** creates an inbox notice. With the [VAPID keys and trigger](docs/DEPLOYMENT.md#vapid-keys-push) configured, subscribed browsers can receive the announcement. The pictured draft was not sent.
- **Kickoff reminders:** the calendar export contains a local 15-minute alert. The operator’s kickoff preview counts matches; it does not send automatic push reminders.
- **Email:** tournament email is separate from the announcement button. Read the [operator notes](SECURITY.md) before enabling it.

## Single sign-on

Players can use a club account without giving the identity provider control over rosters. **Fawz supports OAuth, custom OpenID Connect and SAML.** Being a captain or organizer is a separate assignment.

<p align="center">
  <a href="docs/assets/screens/phone-login-en.png"><img src="docs/assets/screens/phone-login-en.png" alt="Email, password and code sign-in options" width="248"></a>&ensp;
  <a href="docs/assets/screens/sso-mixed-en-390.png"><img src="docs/assets/screens/sso-mixed-en-390.png" alt="Google, Microsoft and Okta next to email sign-in" width="248"></a>&ensp;
  <a href="docs/assets/screens/sso-only-en-390.png"><img src="docs/assets/screens/sso-only-en-390.png" alt="Club SSO and the SAML email prompt" width="248"></a>
</p>
<p align="center"><sub><b>1</b> Sign in with email &nbsp; · &nbsp; <b>2</b> Google, Microsoft and Okta &nbsp; · &nbsp; <b>3</b> Club SSO asks for an email domain</sub></p>

**Start with Microsoft Entra ID and keep email available.** Enable Azure in Supabase, then add these public options to `.env.local` and restart Vite or rebuild:

```dotenv
VITE_AUTH_PROVIDERS=azure
VITE_AUTH_SCOPES="openid email profile"
VITE_AUTH_PASSWORD_DISABLED=false
```

| Register this address | Where it belongs |
| --- | --- |
| `https://<project-ref>.supabase.co/auth/v1/callback` | Microsoft app registration → Web redirect URI. Use the exact callback shown by Supabase. |
| `https://club.example.org/auth/callback` | Supabase → Auth → Redirect URLs. Replace the example origin with your app’s origin. |

For a domain-based SAML connection use `saml:Club SSO` in the provider list. The player enters their club email. A known SAML connection can instead use `saml-id:<provider UUID>`.

[Provider setup and troubleshooting](docs/AUTHENTICATION.md#single-sign-on) · [Reproduce the three screens](docs/AUTHENTICATION.md#compare-sign-in-modes) · [Arabic layout](docs/assets/screens/sso-mixed-ar-360.png)

The screenshots show three signed-out builds. Test the round trip with your own provider before hiding the password form.

## Self-hosting

1. Start with the [deployment runbook](docs/DEPLOYMENT.md). On a fresh linked Supabase project, use `supabase db push --include-roles` so the roles file runs before the migrations. Configure the first organizer and import your player list.
2. Copy `.env.example` to `.env.local`. Set the project URL, publishable key and `VITE_APP_TIMEZONE`. Keep signing keys, push secrets and mail credentials in server-side secret storage.
3. Build and serve `dist/` over HTTPS with a single-page fallback. On iOS 16.4 or later, add the app to the Home Screen from Safari before enabling Web Push. Test QR scanning and notification delivery on your own devices.

**Data and privacy.** Your deployment stores player profiles, team membership and attendance. Use separate test accounts to verify access before uploading a roster. The [offline screen](docs/assets/screens/offline.png) does not provide offline scoring.

## Screenshots

**[Take the guided tour](docs/TOUR.md)** · 49 browser captures, including 32 phone layouts · [Viewports, routes and image hashes](docs/screenshots.json)

<details>
<summary><strong>Browse all 49 screenshots by workflow</strong></summary>

**Match day**

- [Jump from your match to the map, calendar or live scores](docs/assets/screens/phone-home-en.png) · EN
- [Read the same match desk in Arabic](docs/assets/screens/matchday-ar.png) · عربي
- [Filter competitions by division and status](docs/assets/screens/competitions.png) · EN
- [Switch from Competitions to Schedule](docs/assets/screens/phone-fixtures-list.png) · EN
- [Follow the final, RSVP or share the match](docs/assets/screens/match-live-en.png) · EN
- [Check the score and venue in Arabic](docs/assets/screens/match-live-ar.png) · عربي
- [Open Lineup to see starters and positions](docs/assets/screens/phone-match-lineup.png) · EN
- [Open Events to follow goals and cards](docs/assets/screens/match-events.png) · EN

**Competition and team**

- [See the current entry and roster in Overview](docs/assets/screens/phone-hub-overview.png) · EN
- [Trace a knockout match through Bracket](docs/assets/screens/phone-tournament-bracket-en.png) · EN
- [Compare standings in Arabic](docs/assets/screens/phone-tournament-standings-ar.png) · عربي
- [Open Teams for captains and player counts](docs/assets/screens/phone-captain-roster-en.png) · EN
- [Find a player by name](docs/assets/screens/phone-peers-en.png) · EN
- [Open the player QR in Profile — sample code only](docs/assets/screens/my-qr-ar.png) · عربي
- [Find account tools and shortcuts](docs/assets/screens/more-en.png) · EN
- [Open the photo area before the first upload](docs/assets/screens/photos.png) · عربي

**Match announcements**

- [Enable device notifications or mark inbox items read](docs/assets/screens/inbox-en.png) · EN
- [Review unread notices in Arabic](docs/assets/screens/inbox-ar.png) · عربي
- [Prepare a bilingual update — unsent](docs/assets/screens/phone-organizer-notifications-en.png) · EN
- [Check open entries, live games and player activation](docs/assets/screens/phone-organizer-home.png) · EN

**Install and sign in**

- [Start on a phone](docs/assets/screens/phone-splash-en.png) · EN
- [Arabic start screen](docs/assets/screens/splash-ar.png) · عربي
- [Arabic layout on a narrow phone](docs/assets/screens/splash-mobile-ar.png) · عربي
- [Email, password and code sign-in options](docs/assets/screens/phone-login-en.png) · EN
- [Arabic sign-in form](docs/assets/screens/login-ar.png) · عربي
- [Sign-in choices with providers configured](docs/assets/screens/phone-sso-login-en.png) · EN
- [Provider buttons in Arabic](docs/assets/screens/sso-login-ar.png) · عربي
- [Offline fallback page, opened directly](docs/assets/screens/offline.png) · عربي

**Organizer workspace**

- [Manage competitions from the organizer desk](docs/assets/screens/organizer-tournaments-en.png) · EN
- [Check the player register in Arabic](docs/assets/screens/organizer-athletes.png) · عربي
- [Compare an unsent bilingual draft with earlier notices](docs/assets/screens/organizer-notifications-en.png) · EN
- [See the wider dashboard](docs/assets/screens/organizer-home.png) · EN

**Larger views**

- [Filter live games and results](docs/assets/screens/home-en.png) · EN
- [Compare the full schedule across courts](docs/assets/screens/fixtures-list.png) · EN
- [Review a registered team](docs/assets/screens/hub-overview.png) · EN
- [Follow the draw on a wide display](docs/assets/screens/hero-bracket.png) · EN
- [Inspect bracket pairings at laptop width](docs/assets/screens/tournament-bracket-en.png) · EN
- [Read the Arabic table on a wider screen](docs/assets/screens/tournament-standings-ar.png) · عربي
- [Check team entries and roster sizes](docs/assets/screens/captain-roster-en.png) · EN
- [Player market unavailable for this competition — intentional state](docs/assets/screens/free-agents.png) · EN
- [Compare both teams on a match sheet](docs/assets/screens/match-lineup.png) · EN
- [Search the player directory](docs/assets/screens/peers-en.png) · EN
- [Desktop introduction](docs/assets/screens/splash-en.png) · EN
- [Sign in without third-party providers](docs/assets/screens/login-en.png) · EN
- [Compare configured providers on desktop](docs/assets/screens/sso-login-en.png) · EN

**Sign-in configurations**

- [Google, Microsoft and Okta next to email sign-in](docs/assets/screens/sso-mixed-en-390.png) · EN
- [Club SSO and the SAML email prompt](docs/assets/screens/sso-only-en-390.png) · EN
- [Google, Microsoft and Okta next to email sign-in · narrow layout](docs/assets/screens/sso-mixed-ar-360.png) · عربي
- [Club SSO and the SAML email prompt · narrow layout](docs/assets/screens/sso-only-ar-360.png) · عربي

</details>

## Development

React 18, TypeScript, Vite and Tailwind CSS on the client. Supabase provides Auth, PostgreSQL, Storage and Edge Functions. [Architecture](docs/ARCHITECTURE.md) · [Dependencies](package.json)

| Start here | What you’ll find |
| --- | --- |
| `src/features/` · `src/pages/` | Competition rules, match views and organizer workflows |
| `fixtures/` · `vite.fixtures.config.ts` | Local player, captain and organizer examples |
| `public/sw.js` · `scripts/inject-sw-manifest.mjs` | Offline fallback and push handling |
| `supabase/migrations/` · `supabase/functions/` | Database schema, access policies and server-side actions |

```sh
npm run dev        # Application with your project settings
npm run typecheck  # TypeScript
npm run lint       # Lint checks
npm test           # Local tests
npm run build      # Production files in dist/
```

[Test layers and integration requirements](docs/TESTING.md) · [Configuration](docs/CONFIGURATION.md) · [Organizer runbook](docs/OPERATIONS.md)

## Contributing

For a scoring change, include the competition format, the result you entered and the expected next pairing. For a layout change, show the same fixture in English and Arabic.

[Contributor guide](CONTRIBUTING.md) · [Report a security issue privately](SECURITY.md) · [Changelog](CHANGELOG.md)

## License

Code: [MIT](LICENSE). See the [brand notice](NOTICES.md) for use of the Fawz name and mark.

Built by [Waleed Alhamed](https://walhamed.com/) · [Back to quick start](#quick-start)
