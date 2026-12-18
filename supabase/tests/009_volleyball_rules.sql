begin;
select plan(5);
select is((select count(*)::integer from public.tournaments t join public.sports s on s.id=t.sport_id where s.key='volleyball' and t.rules_code<>'volleyball_groups_knockout'),0,'volleyball tournaments use the supported ruleset');
select is((select count(*)::integer from public.tournament_matches m join public.tournaments t on t.id=m.tournament_id join public.sports s on s.id=t.sport_id where m.status='completed' and s.key='volleyball' and m.result_payload is null),0,'completed volleyball matches have canonical results');
select is((select count(*)::integer from public.fixture_draws fd join public.tournaments t on t.id=fd.tournament_id join public.sports s on s.id=t.sport_id where s.key='volleyball' and fd.status='published' and fd.fixture_manifest is null),0,'published volleyball draws retain their manifest');
select ok(has_function_privilege('authenticated','public.admin_publish_fixture_draw(uuid,bigint)','execute'),'authenticated role can reach guarded publication');
select ok(not has_function_privilege('anon','public.admin_publish_fixture_draw(uuid,bigint)','execute'),'anon cannot publish fixtures');
select * from finish();
rollback;
