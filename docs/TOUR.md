# Fawz · visual tour

[README](../README.md) · [Features](FEATURES.md) · [All capture details](screenshots.json)

49 browser captures, including 32 phone layouts. Each image is an original PNG from a running app in Chromium. Signed-in views use in-memory fictional records, not real accounts. No screens were drawn or generated as illustrations. Phone views use touch and a mobile viewport, not a physical device.

## Follow the final

Start with **Falcons vs Wolves** under Live. Open the match sheet, switch between Summary, Lineup and Events, then return to the Autumn Football Cup and open Bracket. In the example, the score is 2–1. On Home, choose Results and return to Live to compare completed and active matches.

<p align="center">
  <a href="assets/screens/phone-home-en.png"><img src="assets/screens/phone-home-en.png" width="246" alt="Jump from your match to the map, calendar or live scores"></a>
  <a href="assets/screens/match-live-ar.png"><img src="assets/screens/match-live-ar.png" width="246" alt="Check the score and venue in Arabic"></a>
  <a href="assets/screens/match-events.png"><img src="assets/screens/match-events.png" width="246" alt="Open Events to follow goals and cards"></a>
</p>

From Profile, open the attendance code. From Notifications, review new messages before turning on device alerts. In the organizer preview, compare the dashboard with the count of competitions, then open Announcements. The typed message is a draft; no one was contacted.

## Reproduce a view

Use Node.js 22. From the project root, run:

```sh
npm ci
npm run fixtures:dev
```

Open the **local preview** links below while the server is running. The [capture list](screenshots.json) records each entry path, role, language, CSS viewport, pixel dimensions and SHA-256 of the original PNG. Use the language switch where available. For phone views, choose a mobile viewport in DevTools, usually 390 × 844. Long pages may include the entire scroll area. Text wrapping, times and rendering can vary by browser. The hashes identify the files in this repository, not a guarantee of identical future renders.

Choose the player, captain or organizer from the link. On a competition page, use the tab named in the caption.

For **built app** entries use `npm run build` followed by `npx vite preview --host 127.0.0.1`, then open the listed route on the printed origin. Use a separate configured environment, never live secrets or private records in a demo. For **SSO preview**, use the regular dev server with `VITE_AUTH_PROVIDERS=google,azure,custom:acme:Acme SSO` in the local environment. The [authentication guide](AUTHENTICATION.md) explains provider setup. Seeing a button does not establish a successful sign-in.

## Screen index

Select a caption to open the full-resolution image. Local preview links load the starting route; use the described controls to reach a tab or dialog.

## Match day

- [Jump from your match to the map, calendar or live scores](assets/screens/phone-home-en.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/home?as=player)
- [Read the same match desk in Arabic](assets/screens/matchday-ar.png) — player · AR · 390 px · [local preview](http://127.0.0.1:4711/home?as=player)
- [Filter competitions by division and status](assets/screens/competitions.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments?as=player)
- [Switch from Competitions to Schedule](assets/screens/phone-fixtures-list.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments?as=player)
- [Follow the final, RSVP or share the match](assets/screens/match-live-en.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010/match/00000000-0000-4000-8000-000000002000?as=player)
- [Check the score and venue in Arabic](assets/screens/match-live-ar.png) — player · AR · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010/match/00000000-0000-4000-8000-000000002000?as=player)
- [Open Lineup to see starters and positions](assets/screens/phone-match-lineup.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010/match/00000000-0000-4000-8000-000000002000?as=player)
- [Open Events to follow goals and cards](assets/screens/match-events.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010/match/00000000-0000-4000-8000-000000002000?as=player)

## Competition and team

- [See the current entry and roster in Overview](assets/screens/phone-hub-overview.png) — captain · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Trace a knockout match through Bracket](assets/screens/phone-tournament-bracket-en.png) — captain · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Compare standings in Arabic](assets/screens/phone-tournament-standings-ar.png) — captain · AR · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Open Teams for captains and player counts](assets/screens/phone-captain-roster-en.png) — captain · EN · 390 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Find a player by name](assets/screens/phone-peers-en.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/peers?as=player)
- [Open the player QR in Profile — sample code only](assets/screens/my-qr-ar.png) — player · AR · 390 px · [local preview](http://127.0.0.1:4711/profile?as=player)
- [Find account tools and shortcuts](assets/screens/more-en.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/more?as=player)
- [Open the photo area before the first upload](assets/screens/photos.png) — player · AR · 390 px · [local preview](http://127.0.0.1:4711/memories?as=player)

## Match announcements

- [Enable device notifications or mark inbox items read](assets/screens/inbox-en.png) — player · EN · 390 px · [local preview](http://127.0.0.1:4711/notifications?as=player)
- [Review unread notices in Arabic](assets/screens/inbox-ar.png) — player · AR · 390 px · [local preview](http://127.0.0.1:4711/notifications?as=player)
- [Prepare a bilingual update — unsent](assets/screens/phone-organizer-notifications-en.png) — admin · EN · 390 px · [local preview](http://127.0.0.1:4711/admin/notifications?as=admin)
- [Check open entries, live games and player activation](assets/screens/phone-organizer-home.png) — admin · EN · 390 px · [local preview](http://127.0.0.1:4711/admin?as=admin)

## Install and sign in

- [Start on a phone](assets/screens/phone-splash-en.png) — signed out · EN · 390 px · built app `/`
- [Arabic start screen](assets/screens/splash-ar.png) — signed out · AR · 390 px · built app `/`
- [Arabic layout on a narrow phone](assets/screens/splash-mobile-ar.png) — signed out · AR · 360 px · built app `/`
- [Email, password and code sign-in options](assets/screens/phone-login-en.png) — signed out · EN · 390 px · built app `/login`
- [Arabic sign-in form](assets/screens/login-ar.png) — signed out · AR · 390 px · built app `/login`
- [Sign-in choices with providers configured](assets/screens/phone-sso-login-en.png) — signed out · EN · 390 px · SSO preview `/login`
- [Provider buttons in Arabic](assets/screens/sso-login-ar.png) — signed out · AR · 390 px · SSO preview `/login`
- [Offline fallback page, opened directly](assets/screens/offline.png) — signed out · AR · 390 px · built app `/offline.html`

## Organizer workspace

- [Manage competitions from the organizer desk](assets/screens/organizer-tournaments-en.png) — admin · EN · 1440 px · [local preview](http://127.0.0.1:4711/admin/tournaments?as=admin)
- [Check the player register in Arabic](assets/screens/organizer-athletes.png) — admin · AR · 1350 px · [local preview](http://127.0.0.1:4711/admin/guests?as=admin)
- [Compare an unsent bilingual draft with earlier notices](assets/screens/organizer-notifications-en.png) — admin · EN · 1366 px · [local preview](http://127.0.0.1:4711/admin/notifications?as=admin)
- [See the wider dashboard](assets/screens/organizer-home.png) — admin · EN · 1340 px · [local preview](http://127.0.0.1:4711/admin?as=admin)

## Larger views

- [Filter live games and results](assets/screens/home-en.png) — player · EN · 1280 px · [local preview](http://127.0.0.1:4711/home?as=player)
- [Compare the full schedule across courts](assets/screens/fixtures-list.png) — player · EN · 1300 px · [local preview](http://127.0.0.1:4711/tournaments?as=player)
- [Review a registered team](assets/screens/hub-overview.png) — captain · EN · 1350 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Follow the draw on a wide display](assets/screens/hero-bracket.png) — captain · EN · 1400 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Inspect bracket pairings at laptop width](assets/screens/tournament-bracket-en.png) — captain · EN · 1320 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Read the Arabic table on a wider screen](assets/screens/tournament-standings-ar.png) — captain · AR · 1080 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Check team entries and roster sizes](assets/screens/captain-roster-en.png) — captain · EN · 1120 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain)
- [Player market unavailable for this competition — intentional state](assets/screens/free-agents.png) — player · EN · 1150 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010/free-agents?as=player)
- [Compare both teams on a match sheet](assets/screens/match-lineup.png) — player · EN · 1200 px · [local preview](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010/match/00000000-0000-4000-8000-000000002000?as=player)
- [Search the player directory](assets/screens/peers-en.png) — player · EN · 1200 px · [local preview](http://127.0.0.1:4711/peers?as=player)
- [Desktop introduction](assets/screens/splash-en.png) — signed out · EN · 1350 px · built app `/`
- [Sign in without third-party providers](assets/screens/login-en.png) — signed out · EN · 1350 px · built app `/login`
- [Compare configured providers on desktop](assets/screens/sso-login-en.png) — signed out · EN · 1350 px · SSO preview `/login`

## Sign-in configurations

These extra views use the **built app**, not the sample identity. Open `/login` after each separate build. Compare [the configuration recipes](AUTHENTICATION.md#compare-sign-in-modes) with the `configuration` field in [screenshots.json](screenshots.json). Provider buttons were rendered locally; no identity provider was contacted.

- [Google, Microsoft and Okta next to email sign-in](assets/screens/sso-mixed-en-390.png) · EN · 390 px
- [Club SSO and the SAML email prompt](assets/screens/sso-only-en-390.png) · EN · 390 px
- [Google, Microsoft and Okta next to email sign-in · narrow layout](assets/screens/sso-mixed-ar-360.png) · AR · 360 px
- [Club SSO and the SAML email prompt · narrow layout](assets/screens/sso-only-ar-360.png) · AR · 360 px
