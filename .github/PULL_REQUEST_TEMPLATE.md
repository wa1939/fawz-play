## What

<!-- One paragraph: what changed and why. Link the issue if one exists. -->

## How it was tested

<!-- Be specific: which commands ran, which suites, Arabic + English screenshots for UI changes. Write "not run" for anything you skipped. -->

- [ ] `npm run typecheck && npm run lint`
- [ ] `npm test`
- [ ] `npm run test:contrast && npm run check:hygiene`
- [ ] `npm run build && npm run test:e2e`
- [ ] `npm run verify:db` (only if SQL changed)

## Checklist

- [ ] User-facing strings are bilingual `t('عربي', 'English')`
- [ ] No hard-coded hosts, project refs or organization names (use `src/config/app.ts` / `_shared/email/config.ts`)
- [ ] New Edge Functions have a `verify_jwt` entry in `supabase/config.toml`
- [ ] New SQL is a new timestamped migration with a pgTAP test
- [ ] Docs updated (README / docs/*.md) when behaviour or configuration changed
