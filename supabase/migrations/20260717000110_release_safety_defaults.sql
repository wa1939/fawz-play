-- Preserve the current tournament creation form until the rules-aware admin
-- commands land. Named sport profiles are still backfilled by 00100; this
-- default only covers newly inserted rows whose caller omits rules_code.
alter table public.tournaments
  alter column rules_code set default 'generic_knockout';
