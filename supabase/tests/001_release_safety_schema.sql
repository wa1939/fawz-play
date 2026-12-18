begin;
select plan(25);

select has_table('public', 'match_result_history', 'result history exists');
select has_table('public', 'match_lineup_publications', 'lineup publication header exists');
select has_table('public', 'match_lineups', 'lineup entries exist');
select has_table('public', 'fixture_draws', 'fixture draw audit exists');
select has_table('public', 'tournament_rankings', 'ranking revisions exist');
select has_table('public', 'tournament_tiebreak_resolutions', 'tiebreak audit exists');

select has_column('public', 'tournaments', 'rules_code', 'tournaments have rules_code');
select has_column('public', 'tournaments', 'version', 'tournaments are versioned');
select has_column('public', 'tournament_matches', 'result_payload', 'matches have canonical result payloads');
select has_column('public', 'tournament_matches', 'version', 'matches are versioned');
select has_column('public', 'tournament_teams', 'entry_kind', 'teams distinguish individual entries');
select has_column('public', 'tournament_teams', 'version', 'teams are versioned');

select is(
  (select count(*)::integer from public.sports where key in (
    'football','padel','volleyball','tennis','bowling','cricket','table_tennis',
    'esports_fifa','esports_tekken'
  )),
  9,
  'stable sport keys are seeded'
);

select is(
  (select count(*)::integer from pg_trigger
   where not tgisinternal and tgname in (
     'trg_advance_match_winner','on_match_winner_change',
     'trg_advance_football_play_in','trg_finalize_tournament'
   )),
  0,
  'implicit tournament advancement triggers are removed'
);

select is(
  (select count(*)::integer
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public'
     and p.proname in (
       'generate_full_bracket','assign_free_agents_to_teams',
       'add_latecomers_to_bracket','generate_football_pot_draw',
       'generate_football_playoffs','generate_group_stage'
     )
     and has_function_privilege('authenticated', p.oid, 'execute')),
  0,
  'authenticated cannot execute destructive legacy generators'
);

select ok(
  (select bool_and(relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in (
     'match_result_history','match_lineup_publications','match_lineups',
     'fixture_draws','tournament_rankings','tournament_tiebreak_resolutions'
   )),
  'all authoritative tables use RLS'
);

select is(
  (select count(*)::integer from pg_publication_tables
   where pubname='supabase_realtime' and schemaname='public'
     and tablename in (
       'tournaments','tournament_teams','tournament_participants','tournament_groups',
       'fixture_draws','tournament_rankings','tournament_tiebreak_resolutions',
       'tournament_matches','match_events','match_lineup_publications','match_lineups',
       'tournament_awards','team_invites','match_attendance'
     )),
  14,
  'canonical public tournament tables are published to realtime'
);

select col_is_pk('public', 'fixture_draws', 'id', 'fixture draws use UUID primary keys');
select col_not_null('public', 'fixture_draws', 'created_at', 'fixture draws record creation time');
select col_not_null('public', 'match_result_history', 'created_at', 'history records creation time');
select col_not_null('public', 'match_lineup_publications', 'version', 'published lineups are versioned');
select col_not_null('public', 'tournament_rankings', 'revision', 'rankings are revisioned');
select col_not_null('public', 'tournament_tiebreak_resolutions', 'resolution_revision', 'tiebreaks are revisioned');
select col_not_null('public', 'tournament_matches', 'status', 'match lifecycle is explicit');
select col_not_null('public', 'tournaments', 'rules_version', 'rules are versioned');

select * from finish();
rollback;
