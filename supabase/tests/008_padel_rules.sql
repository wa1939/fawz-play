begin;
select plan(5);
select has_function('public','admin_set_tournament_rules',array['uuid','bigint','text','jsonb'],'sport rules command exists');
select ok(not has_function_privilege('anon','public.admin_set_tournament_rules(uuid,bigint,text,jsonb)','execute'),'anon cannot change sport rules');
select is((select count(*)::integer from public.tournaments t join public.sports s on s.id=t.sport_id where s.key='padel' and t.rules_code<>'padel_groups_knockout'),0,'padel tournaments use the supported ruleset');
select is((select count(*)::integer from public.tournament_matches m join public.tournaments t on t.id=m.tournament_id join public.sports s on s.id=t.sport_id where m.status='completed' and s.key='padel' and (m.score_a is null or m.score_b is null)),0,'completed padel matches have scores');
select is((select count(*)::integer from public.fixture_draws fd join public.tournaments t on t.id=fd.tournament_id join public.sports s on s.id=t.sport_id where s.key='padel' and fd.status='published' and fd.fixture_manifest is null),0,'published padel draws retain their manifest');
select * from finish();
rollback;
