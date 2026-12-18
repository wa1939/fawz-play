begin;
select plan(14);

select ok(
  exists(select 1 from private.sport_registration_rules where sport_key='bowling'),
  'Bowling owns an active registration rule'
);
select is(
  (select registration_policy from private.sport_registration_rules where sport_key='bowling'),
  'individual',
  'Bowling registers individuals (20260807170717 moved bowling to individual after this suite was written)'
);
select is(
  (select tournament_format::text from private.sport_registration_rules where sport_key='bowling'),
  'solo',
  'Bowling uses the solo format (20260807170717)'
);
select is((select team_size from private.sport_registration_rules where sport_key='bowling'),1,'Bowling squad size is one (20260807170717)');
select is((select squad_min from private.sport_registration_rules where sport_key='bowling'),1,'Bowling minimum squad is one (20260807170717)');
select is((select squad_max from private.sport_registration_rules where sport_key='bowling'),1,'Bowling maximum squad is one (20260807170717)');
select is((select supports_female from private.sport_registration_rules where sport_key='bowling'),true,'Bowling supports women');
select is((select supports_male from private.sport_registration_rules where sport_key='bowling'),false,'Bowling is women-only');
select is((select default_rules_code from private.sport_registration_rules where sport_key='bowling'),'manual_ranked_event','Bowling uses manual ranking');
select is(
  (select count(*)::integer from public.tournaments t join public.sports s on s.id=t.sport_id
   where t.season_year=2026 and s.key='bowling' and t.gender_division='female'),
  1,
  'one women Bowling tournament is seeded'
);
select is(
  (select count(*)::integer from public.tournaments t join public.sports s on s.id=t.sport_id
   where t.season_year=2026 and s.key='bowling' and t.gender_division='male'),
  0,
  'no men Bowling tournament is seeded'
);
select is(
  (select allow_free_agent from public.tournaments t join public.sports s on s.id=t.sport_id
   where t.season_year=2026 and s.key='bowling' and t.gender_division='female'),
  false,
  'women Bowling does not allow free players'
);

create temporary table female_bowling_users as
select tests.create_user('female-bowling-admin@example.test','female') as admin_id;
grant select on female_bowling_users to authenticated;
select tests.grant_role(admin_id,'admin') from female_bowling_users;
select tests.authenticate_as(admin_id) from female_bowling_users;

select throws_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='bowling'),'name_en','Men Bowling','gender_division','male','season_year',2027),
    'manual_ranked_event',jsonb_build_object('score_label','Points')
  )$$,
  '23514','FAWZ_DIVISION_NOT_SUPPORTED','admin cannot create men Bowling'
);
select lives_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='bowling'),'name_en','Women Bowling','gender_division','female','season_year',2027),
    'manual_ranked_event',jsonb_build_object('score_label','Points')
  )$$,
  'admin can create women Bowling'
);

select * from finish();
rollback;
