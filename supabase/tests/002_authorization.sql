begin;
select plan(6);

select ok(not has_function_privilege('anon', 'public.generate_full_bracket(uuid)', 'execute'),
  'anon cannot regenerate a bracket');
select ok(not has_function_privilege('authenticated', 'public.generate_full_bracket(uuid)', 'execute'),
  'athletes cannot regenerate a bracket');
select ok(to_regprocedure('public.assign_free_agents_to_teams(uuid)') is null,
  'obsolete bulk free-agent assignment is absent');
select ok(not has_function_privilege('authenticated', 'public.add_latecomers_to_bracket(uuid)', 'execute'),
  'athletes cannot rewrite the bracket for latecomers');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'),
  'private authorization helpers are not exposed');
select ok(not has_function_privilege('authenticated', 'private.require_admin()', 'execute'),
  'athletes cannot invoke the admin helper directly');

select * from finish();
rollback;
