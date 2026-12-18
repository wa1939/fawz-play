begin;
select plan(15);

select has_column('private','sport_registration_rules','default_rules_code','sport capabilities own a default rule');
select is(
  (select default_rules_code from private.sport_registration_rules where sport_key='football'),
  'football_balanced_league_playoffs',
  'Football owns the balanced league rule'
);
select is((
  select count(*)::integer
  from private.sport_registration_rules
  where sport_key<>'football' and default_rules_code='football_balanced_league_playoffs'
),0,'non-Football sports cannot own the Football rule');

create temporary table sport_rule_users as
select tests.create_user('sport-rule-admin@example.test','male') as admin_id;
grant select on sport_rule_users to authenticated;
select tests.grant_role(admin_id,'admin') from sport_rule_users;
select tests.authenticate_as(admin_id) from sport_rule_users;

select results_eq(
  $$select sport_key,rules_code from public.get_admin_sport_tournament_capabilities()
    where sport_key in ('football','padel') order by sport_key$$,
  $$values
    ('football','football_balanced_league_playoffs'),
    ('padel','padel_groups_knockout')$$,
  'capability RPC publishes each server-owned rule'
);
select is(
  (select count(*)::integer from public.get_admin_sport_registration_capabilities()),
  10,
  'registration capability RPC includes every active sport (bowling added by 20260804100000)'
);
select ok(exists(select 1 from public.get_admin_sport_registration_capabilities() where sport_key='bowling'),'capability RPC publishes the bowling rule');
select throws_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='football'),'name_en','Invalid Football Rule','gender_division','male','season_year',2099),
    'generic_league',jsonb_build_object('score_label','Score','result_kind','aggregate','draw_allowed',true,'best_of',1,'advancement_count',0)
  )$$,
  '23514','FAWZ_RULES_CODE_NOT_SUPPORTED','admin create rejects a generic Football rule'
);
select throws_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='padel'),'name_en','Invalid Padel Rule','gender_division','male','season_year',2099),
    'football_balanced_league_playoffs',jsonb_build_object('team_count',18,'league_rounds',5)
  )$$,
  '23514','FAWZ_RULES_CODE_NOT_SUPPORTED','admin create rejects the Football rule for Padel'
);
select lives_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='football'),'name_en','Valid Football Rule','gender_division','male','season_year',2099),
    'football_balanced_league_playoffs',jsonb_build_object('team_count',18,'league_rounds',5)
  )$$,
  'admin create accepts the Football rule for Football'
);
reset role;

select throws_ok(
  $$insert into public.tournaments(
      sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
      rules_code,format_meta,season_year,gender_division,registration_policy
    ) values(
      (select id from public.sports where key='football'),'Direct Invalid Football Rule',
      'team',11,16,16,true,'generic_league',
      jsonb_build_object('score_label','Score','result_kind','aggregate','draw_allowed',true,'best_of',1,'advancement_count',0),
      2098,'male','team_or_free_agent'
    )$$,
  '23514','FAWZ_RULES_CODE_NOT_SUPPORTED','table trigger rejects a direct generic Football insert'
);
select throws_ok(
  $$insert into public.tournaments(
      sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
      rules_code,format_meta,season_year,gender_division,registration_policy
    ) values(
      (select id from public.sports where key='padel'),'Direct Invalid Padel Rule',
      'team',2,2,2,false,'football_balanced_league_playoffs',
      jsonb_build_object('team_count',18,'league_rounds',5),2098,'male','team_only'
    )$$,
  '23514','FAWZ_RULES_CODE_NOT_SUPPORTED','table trigger rejects Football masquerading as Padel'
);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  rules_code,format_meta,season_year,gender_division,registration_policy,version
) values(
  '23000000-0000-4000-8000-000000000001',
  (select id from public.sports where key='padel'),'Valid Padel Rule Fixture',
  'team',2,2,2,false,'padel_groups_knockout',
  jsonb_build_object('groups',4,'advance_per_group',2,'target_games',6,'win_by',2,'tiebreak_at',6,'tiebreak_points',7,'deciding_set','full'),
  2098,'male','team_only',1
);
select throws_ok(
  $$update public.tournaments set rules_code='football_balanced_league_playoffs',
      format_meta=jsonb_build_object('team_count',18,'league_rounds',5)
    where id='23000000-0000-4000-8000-000000000001'$$,
  '23514','FAWZ_RULES_CODE_NOT_SUPPORTED','table trigger rejects a direct incompatible rule update'
);

select tests.authenticate_as(admin_id) from sport_rule_users;
select throws_ok(
  $$select public.admin_set_tournament_rules(
    '23000000-0000-4000-8000-000000000001',1,
    'football_balanced_league_playoffs',jsonb_build_object('team_count',18,'league_rounds',5)
  )$$,
  '23514','FAWZ_RULES_CODE_NOT_SUPPORTED','rules RPC cannot assign the Football rule to Padel'
);
reset role;

select is(
  (select rules_code from public.tournaments where id='23000000-0000-4000-8000-000000000001'),
  'padel_groups_knockout',
  'failed rule changes preserve the Padel rule'
);
select is((
  select count(*)::integer
  from public.tournaments tournament
  join private.sport_registration_rules rule on rule.sport_id=tournament.sport_id
  where tournament.rules_code is distinct from rule.default_rules_code
),0,'all tournaments satisfy the sport rule invariant');

select * from finish();
rollback;
