begin;
select plan(20);

select has_function(
  'public',
  'request_signup_lookup_roster',
  array['text'],
  'the signup roster lookup exists'
);
select has_function(
  'public',
  'request_signup_lookup_profile',
  array['text'],
  'the signup profile lookup exists'
);

select is(
  (
    select array_agg(argument.name order by argument.ordinality)
    from pg_proc procedure
    cross join lateral unnest(
      procedure.proargnames,
      procedure.proargmodes
    ) with ordinality as argument(name,mode,ordinality)
    where procedure.oid=to_regprocedure(
      'public.request_signup_lookup_roster(text)'
    )
      and argument.mode='t'
  ),
  array['email','full_name_ar','full_name_en','gender']::text[],
  'the roster lookup returns only signup adapter fields'
);
select is(
  (
    select array_agg(argument.name order by argument.ordinality)
    from pg_proc procedure
    cross join lateral unnest(
      procedure.proargnames,
      procedure.proargmodes
    ) with ordinality as argument(name,mode,ordinality)
    where procedure.oid=to_regprocedure(
      'public.request_signup_lookup_profile(text)'
    )
      and argument.mode='t'
  ),
  array['id','email','activated_at']::text[],
  'the profile lookup returns only signup adapter fields'
);

select ok(
  (
    select procedure.prosecdef
      and procedure.provolatile='s'
      and array_length(procedure.proconfig,1)=1
      and replace(procedure.proconfig[1],'"','')='search_path='
    from pg_proc procedure
    where procedure.oid=to_regprocedure(
      'public.request_signup_lookup_roster(text)'
    )
  ),
  'the roster lookup is stable and hardened with an empty search path'
);
select ok(
  (
    select procedure.prosecdef
      and procedure.provolatile='s'
      and array_length(procedure.proconfig,1)=1
      and replace(procedure.proconfig[1],'"','')='search_path='
    from pg_proc procedure
    where procedure.oid=to_regprocedure(
      'public.request_signup_lookup_profile(text)'
    )
  ),
  'the profile lookup is stable and hardened with an empty search path'
);

select ok(
  (
    select
      not exists(
        select 1
        from aclexplode(coalesce(
          procedure.proacl,
          acldefault('f',procedure.proowner)
        )) privilege
        where privilege.grantee=0
          and privilege.privilege_type='EXECUTE'
      )
      and not has_function_privilege('anon',procedure.oid,'execute')
      and not has_function_privilege('authenticated',procedure.oid,'execute')
      and has_function_privilege('service_role',procedure.oid,'execute')
    from pg_proc procedure
    where procedure.oid=to_regprocedure(
      'public.request_signup_lookup_roster(text)'
    )
  ),
  'only service_role can execute the roster lookup'
);
select ok(
  (
    select
      not exists(
        select 1
        from aclexplode(coalesce(
          procedure.proacl,
          acldefault('f',procedure.proowner)
        )) privilege
        where privilege.grantee=0
          and privilege.privilege_type='EXECUTE'
      )
      and not has_function_privilege('anon',procedure.oid,'execute')
      and not has_function_privilege('authenticated',procedure.oid,'execute')
      and has_function_privilege('service_role',procedure.oid,'execute')
    from pg_proc procedure
    where procedure.oid=to_regprocedure(
      'public.request_signup_lookup_profile(text)'
    )
  ),
  'only service_role can execute the profile lookup'
);

select ok(
  (
    select index.indisunique
      and pg_get_expr(index.indexprs,index.indrelid) ~*
        'lower.*(trim|btrim).*email'
    from pg_index index
    where index.indexrelid=
      to_regclass('public.invited_guests_normalized_email_key')
  ),
  'the unique normalized roster lookup index remains installed'
);

create temporary table normalized_lookup_fixture as
select
  tests.create_user('normalized-mixed@example.test','female') as mixed_user_id,
  tests.create_user('normalized-literal%_identity@example.test','male')
    as literal_user_id,
  tests.create_user('normalized-wildcard-decoy@example.test','male')
    as wildcard_decoy_user_id;

update public.profiles profile
set
  email=case
    when profile.id=fixture.mixed_user_id
      then '  Normalized.Mixed@Example.Test  '
    when profile.id=fixture.literal_user_id
      then '  Normalized.Literal%_Identity@Example.Test  '
    when profile.id=fixture.wildcard_decoy_user_id
      then 'Normalized.WildXXMissing@Example.Test'
  end,
  activated_at=case
    when profile.id=fixture.literal_user_id then now()
    else profile.activated_at
  end
from normalized_lookup_fixture fixture
where profile.id in (
  fixture.mixed_user_id,
  fixture.literal_user_id,
  fixture.wildcard_decoy_user_id
);

update public.invited_guests athlete
set
  email=case
    when lower(trim(athlete.email))='normalized-mixed@example.test'
      then '  Normalized.Mixed@Example.Test  '
    when lower(trim(athlete.email))=
      'normalized-literal%_identity@example.test'
      then '  Normalized.Literal%_Identity@Example.Test  '
    when lower(trim(athlete.email))='normalized-wildcard-decoy@example.test'
      then 'Normalized.WildXXMissing@Example.Test'
  end,
  full_name_ar='Example Arabic',
  full_name_en='Example English'
where lower(trim(athlete.email)) in (
  'normalized-mixed@example.test',
  'normalized-literal%_identity@example.test',
  'normalized-wildcard-decoy@example.test'
);

select is(
  (
    select to_jsonb(result)
    from public.request_signup_lookup_roster(
      ' normalized.mixed@EXAMPLE.TEST '
    ) result
  ),
  jsonb_build_object(
    'email','  Normalized.Mixed@Example.Test  ',
    'full_name_ar','Example Arabic',
    'full_name_en','Example English',
    'gender','female'
  ),
  'roster lookup normalizes mixed-case and surrounding whitespace'
);
select is(
  (
    select result.id
    from public.request_signup_lookup_profile(
      ' normalized.mixed@EXAMPLE.TEST '
    ) result
  ),
  (select mixed_user_id from normalized_lookup_fixture),
  'profile lookup normalizes mixed-case and surrounding whitespace'
);
select is(
  (
    select result.email
    from public.request_signup_lookup_roster(
      ' normalized.literal%_identity@EXAMPLE.TEST '
    ) result
  ),
  '  Normalized.Literal%_Identity@Example.Test  ',
  'roster lookup treats percent and underscore as literal identity characters'
);
select is(
  (
    select result.id
    from public.request_signup_lookup_profile(
      ' normalized.literal%_identity@EXAMPLE.TEST '
    ) result
  ),
  (select literal_user_id from normalized_lookup_fixture),
  'profile lookup treats percent and underscore as literal identity characters'
);

select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_roster(
      'normalized.wild%_missing@example.test'
    )
  ),
  0,
  'roster lookup does not wildcard-match a different stored identity'
);
select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_profile(
      'normalized.wild%_missing@example.test'
    )
  ),
  0,
  'profile lookup does not wildcard-match a different stored identity'
);
select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_roster('normalized-absent@example.test')
  ),
  0,
  'roster lookup returns no row for a missing identity'
);
select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_profile('normalized-absent@example.test')
  ),
  0,
  'profile lookup returns no row for a missing identity'
);
select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_roster('   ')
  ),
  0,
  'roster lookup fails closed for blank input'
);
select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_roster(null)
  ),
  0,
  'roster lookup fails closed for null input'
);
select is(
  (
    select count(*)::integer
    from public.request_signup_lookup_profile(null)
  ),
  0,
  'profile lookup fails closed for null input'
);

select * from finish();
rollback;
