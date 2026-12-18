begin;
select plan(8);
select has_function('public','register_for_tournament',array['uuid','text'],'registration command exists');
select has_function('public','unregister_from_tournament',array['uuid'],'unregister command exists');
select has_function('public','admin_set_registration_state',array['uuid','bigint','boolean','timestamp with time zone'],'admin registration state exists');
select has_function('public','get_registration_state',array['uuid'],'registration projection exists');
select ok(not has_function_privilege('anon','public.register_for_tournament(uuid,text)','execute'),'anon cannot register');
select ok(not has_table_privilege('authenticated','public.tournament_participants','insert'),'participants cannot bypass commands');
select is((select count(*)::integer from public.tournament_participants p join public.tournament_teams t on t.id=p.team_id where p.tournament_id<>t.tournament_id),0,'participant team ownership is valid');
select is((select count(*)::integer from (
  select tournament_id,user_id
  from public.tournament_participants
  group by tournament_id,user_id
  having count(*)>1
) duplicate_registrations),0,'one registration per tournament and user');
select * from finish();
rollback;
