begin;
select plan(52);

select has_table(
  'public',
  'password_change_requirements',
  'forced password changes have private issuance cycles'
);
select ok(
  (
    select relrowsecurity
    from pg_class
    where oid='public.password_change_requirements'::regclass
  ),
  'password change cycles enforce RLS'
);
select ok(
  not has_table_privilege('anon','public.password_change_requirements','select')
  and not has_table_privilege(
    'authenticated',
    'public.password_change_requirements',
    'select'
  )
  and has_table_privilege(
    'service_role',
    'public.password_change_requirements',
    'select'
  ),
  'only service orchestration can inspect password state'
);
select has_column(
  'public',
  'password_change_requirements',
  'key_version',
  'issuance identifies its dedicated versioned key'
);
select has_column(
  'public',
  'password_change_requirements',
  'completion_id',
  'completion retries have a stable operation id'
);
select has_column(
  'public',
  'password_change_requirements',
  'auth_write_lease_until',
  'ambiguous Auth writes retain a single-flight lease'
);
select has_column(
  'public',
  'password_change_requirements',
  'completion_lease_until',
  'ambiguous user password writes have a bounded recovery lease'
);
select has_function(
  'public',
  'begin_temporary_password_change',
  array['uuid','uuid','uuid'],
  'cycle claim/resume exists'
);
select has_function(
  'public',
  'activate_temporary_password_change',
  array['uuid','uuid','uuid'],
  'attempt-bound activation exists'
);
select has_function(
  'public',
  'reserve_password_completion',
  array['uuid','uuid','uuid','text'],
  'candidate-bound completion reservation exists'
);
select has_function(
  'public',
  'abort_password_completion',
  array['uuid','uuid','uuid','text'],
  'definitively rejected Auth writes can release their reservation'
);
select has_function(
  'public',
  'confirm_temporary_password_ready',
  array['uuid','uuid'],
  'ready state can be rechecked before disclosure'
);
select has_function(
  'public',
  'finalize_password_change',
  array['uuid','uuid','uuid','text'],
  'receipt-bound trusted finalization exists'
);
select ok(
  (
    select count(*)=6
      and bool_and(procedure.prosecdef)
      and bool_and(
        replace(
          coalesce(array_to_string(procedure.proconfig,','),''),
          '"',
          ''
        )='search_path='
      )
    from pg_proc procedure
    join pg_namespace namespace on namespace.oid=procedure.pronamespace
    where namespace.nspname='public'
      and procedure.proname in (
        'begin_temporary_password_change',
        'activate_temporary_password_change',
        'reserve_password_completion',
        'abort_password_completion',
        'confirm_temporary_password_ready',
        'finalize_password_change'
      )
  ),
  'password orchestration functions are hardened security definers'
);
select ok(
  (
    select count(*)=6
      and bool_and(
        not has_function_privilege('anon',procedure.oid,'execute')
        and not has_function_privilege(
          'authenticated',
          procedure.oid,
          'execute'
        )
        and has_function_privilege('service_role',procedure.oid,'execute')
      )
    from pg_proc procedure
    join pg_namespace namespace on namespace.oid=procedure.pronamespace
    where namespace.nspname='public'
      and procedure.proname in (
        'begin_temporary_password_change',
        'activate_temporary_password_change',
        'reserve_password_completion',
        'abort_password_completion',
        'confirm_temporary_password_ready',
        'finalize_password_change'
      )
  ),
  'only service role can orchestrate password cycles'
);
select ok(
  (
    select procedure.prosecdef
      and replace(
        coalesce(array_to_string(procedure.proconfig,','),''),
        '"',
        ''
      )='search_path='
      and not has_function_privilege('anon',procedure.oid,'execute')
      and has_function_privilege('authenticated',procedure.oid,'execute')
    from pg_proc procedure
    where procedure.oid=to_regprocedure('public.mark_password_set()')
  ),
  'legacy invite completion retains its exact hardened grant boundary'
);

create temporary table password_cycle_fixture as
select tests.create_user(
  'verified-password-cycle@example.test',
  'male'
) as user_id;
update public.profiles profile
set activated_at=now(),must_change_password=false
from password_cycle_fixture fixture
where profile.id=fixture.user_id;

select is(
  (
    select
      (claimed.result->>'status')||':'
      ||(claimed.result->>'cycle_id')||':'
      ||(claimed.result->>'may_attempt')||':'
      ||(claimed.result->>'key_version')||':'
      ||(claimed.result->>'auth_attempt_id')
    from (
      select public.begin_temporary_password_change(
        user_id,
        '31000000-0000-4000-8000-000000000001',
        '31000000-0000-4000-8000-000000000011'
      ) as result
      from password_cycle_fixture
    ) claimed
  ),
  'updating:31000000-0000-4000-8000-000000000001:true:hmac-v1:31000000-0000-4000-8000-000000000011',
  'first issuance claims one cycle and Auth attempt'
);
select ok(
  (
    select profile.must_change_password
    from public.profiles profile
    join password_cycle_fixture fixture on fixture.user_id=profile.id
  ),
  'issuance forces password replacement before Auth'
);
select is(
  (
    select
      requirement.status||':'
      ||requirement.auth_attempt_id::text||':'
      ||(requirement.auth_write_lease_until > requirement.updated_at)::text
    from public.password_change_requirements requirement
    join password_cycle_fixture fixture on fixture.user_id=requirement.user_id
    where requirement.cycle_id='31000000-0000-4000-8000-000000000001'
  ),
  'updating:31000000-0000-4000-8000-000000000011:true',
  'Auth write is single-flight and lease bounded'
);
select is(
  (
    select (
      public.begin_temporary_password_change(
        user_id,
        '31000000-0000-4000-8000-000000000002',
        '31000000-0000-4000-8000-000000000012'
      )->>'cycle_id'
    )||':'||(
      public.begin_temporary_password_change(
        user_id,
        '31000000-0000-4000-8000-000000000002',
        '31000000-0000-4000-8000-000000000012'
      )->>'may_attempt'
    )
    from password_cycle_fixture
  ),
  '31000000-0000-4000-8000-000000000001:false',
  'overlapping issuance converges on the leased cycle without another Auth write'
);
select is(
  (
    select public.activate_temporary_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000099'
    )
    from password_cycle_fixture
  ),
  false,
  'a stale Auth attempt cannot activate the cycle'
);
select is(
  (
    select public.activate_temporary_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000011'
    )
    from password_cycle_fixture
  ),
  true,
  'the exact successful Auth attempt activates the cycle'
);
select is(
  (
    select requirement.status
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000001'
  ),
  'ready',
  'the temporary credential becomes ready durably'
);
select is(
  (
    select public.confirm_temporary_password_ready(
      user_id,
      '31000000-0000-4000-8000-000000000001'
    )
    from password_cycle_fixture
  ),
  true,
  'admin disclosure rechecks the exact ready cycle'
);
select is(
  (
    select (
      public.begin_temporary_password_change(
        user_id,
        '31000000-0000-4000-8000-000000000002',
        '31000000-0000-4000-8000-000000000012'
      )->>'cycle_id'
    )||':'||(
      public.begin_temporary_password_change(
        user_id,
        '31000000-0000-4000-8000-000000000002',
        '31000000-0000-4000-8000-000000000012'
      )->>'status'
    )
    from password_cycle_fixture
  ),
  '31000000-0000-4000-8000-000000000001:ready',
  'ready issuance retries return the same credential cycle'
);
select tests.authenticate_as(user_id) from password_cycle_fixture;
select throws_ok(
  $$select public.mark_password_set()$$,
  '42501',
  'PASSWORD_COMPLETION_REQUIRES_TRUSTED_FLOW',
  'temporary password cannot self-finalize'
);
reset role;
update auth.users auth_user
set encrypted_password='athlete-password-x'
from password_cycle_fixture fixture
where auth_user.id=fixture.user_id;
select tests.authenticate_as(user_id) from password_cycle_fixture;
select throws_ok(
  $$select public.mark_password_set()$$,
  '42501',
  'PASSWORD_COMPLETION_REQUIRES_TRUSTED_FLOW',
  'temporary to X cannot bypass trusted completion'
);
reset role;
update auth.users auth_user
set encrypted_password='temporary-password-again'
from password_cycle_fixture fixture
where auth_user.id=fixture.user_id;
select tests.authenticate_as(user_id) from password_cycle_fixture;
select throws_ok(
  $$select public.mark_password_set()$$,
  '42501',
  'PASSWORD_COMPLETION_REQUIRES_TRUSTED_FLOW',
  'temporary to X to temporary still cannot bypass trusted completion'
);
reset role;

select is(
  (
    select public.reserve_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000021',
      'candidate-key-a'
    )
    from password_cycle_fixture
  ),
  true,
  'one candidate reserves the ready cycle'
);
select is(
  (
    select
      requirement.status||':'
      ||requirement.completion_id::text||':'
      ||requirement.completion_key
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000001'
  ),
  'completing:31000000-0000-4000-8000-000000000021:candidate-key-a',
  'completion state binds operation and candidate'
);
select is(
  (
    select public.begin_temporary_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000002',
      '31000000-0000-4000-8000-000000000012'
    )
    from password_cycle_fixture
  ),
  null::jsonb,
  'admin issuance cannot start during completion'
);
select is(
  (
    select public.reserve_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000022',
      'candidate-key-a'
    )
    from password_cycle_fixture
  ),
  true,
  'a reloaded browser can reclaim the same candidate with a new operation id'
);
select is(
  (
    select requirement.completion_id
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000001'
  ),
  '31000000-0000-4000-8000-000000000022'::uuid,
  'candidate recovery records the latest browser operation'
);
select is(
  (
    select public.reserve_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000021',
      'candidate-key-b'
    )
    from password_cycle_fixture
  ),
  false,
  'a different candidate cannot share the reservation'
);
select is(
  (
    select public.abort_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000021',
      'candidate-key-a'
    )
    from password_cycle_fixture
  ),
  false,
  'a stale operation cannot release another browser reservation'
);
select is(
  (
    select public.abort_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000022',
      'candidate-key-a'
    )
    from password_cycle_fixture
  ),
  true,
  'a definitive Auth rejection releases the exact reservation'
);
select is(
  (
    select requirement.status||':'
      ||coalesce(requirement.completion_id::text, 'none')||':'
      ||coalesce(requirement.completion_key, 'none')
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000001'
  ),
  'ready:none:none',
  'released reservations are editable again'
);
select is(
  (
    select public.reserve_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000023',
      'candidate-key-b'
    )
    from password_cycle_fixture
  ),
  true,
  'the athlete can submit a corrected candidate after rejection'
);
select is(
  (
    select public.reserve_password_completion(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000024',
      'candidate-key-b'
    )
    from password_cycle_fixture
  ),
  true,
  'the corrected candidate also survives a browser reload'
);
select is(
  (
    select public.finalize_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000024',
      'candidate-key-b'
    )
    from password_cycle_fixture
  ),
  true,
  'the reclaimed candidate finalizes the password cycle'
);
select is(
  (
    select profile.must_change_password
    from public.profiles profile
    join password_cycle_fixture fixture on fixture.user_id=profile.id
  ),
  false,
  'trusted finalization clears the force-change flag'
);
select is(
  (
    select requirement.status
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000001'
  ),
  'completed',
  'trusted finalization records a completed receipt'
);
select is(
  (
    select public.finalize_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000001',
      '31000000-0000-4000-8000-000000000025',
      'candidate-key-b'
    )
    from password_cycle_fixture
  ),
  true,
  'completed candidate replay tolerates a lost browser operation id'
);

update public.profiles profile
set must_change_password=true
from password_cycle_fixture fixture
where profile.id=fixture.user_id;
insert into public.password_change_requirements(
  cycle_id,
  user_id,
  status
)
select
  '31000000-0000-4000-8000-000000000005',
  user_id,
  'legacy'
from password_cycle_fixture;
select is(
  (
    select public.begin_temporary_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000006',
      '31000000-0000-4000-8000-000000000016'
    )->>'status'
    from password_cycle_fixture
  ),
  'updating',
  'legacy forced accounts require a safe deterministic reissue'
);
select is(
  (
    select requirement.status
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000005'
  ),
  'cancelled',
  'safe reissue closes the unverifiable legacy state'
);
select tests.authenticate_as(user_id) from password_cycle_fixture;
select throws_ok(
  $$select public.mark_password_set()$$,
  '42501',
  'PASSWORD_COMPLETION_REQUIRES_TRUSTED_FLOW',
  'reissued forced accounts still require trusted completion'
);
reset role;

create temporary table abandoned_completion_fixture as
select tests.create_user(
  'abandoned-password-cycle@example.test',
  'female'
) as user_id;
do $$
declare
  v_user_id uuid;
begin
  select user_id into v_user_id from abandoned_completion_fixture;
  perform public.begin_temporary_password_change(
    v_user_id,
    '31000000-0000-4000-8000-000000000031',
    '31000000-0000-4000-8000-000000000041'
  );
  perform public.activate_temporary_password_change(
    v_user_id,
    '31000000-0000-4000-8000-000000000031',
    '31000000-0000-4000-8000-000000000041'
  );
  perform public.reserve_password_completion(
    v_user_id,
    '31000000-0000-4000-8000-000000000031',
    '31000000-0000-4000-8000-000000000051',
    'abandoned-candidate'
  );
end;
$$;
update public.password_change_requirements
set completion_lease_until=clock_timestamp() - interval '1 second'
where cycle_id='31000000-0000-4000-8000-000000000031';
select is(
  (
    select public.begin_temporary_password_change(
      user_id,
      '31000000-0000-4000-8000-000000000032',
      '31000000-0000-4000-8000-000000000042'
    )->>'cycle_id'
    from abandoned_completion_fixture
  ),
  '31000000-0000-4000-8000-000000000032',
  'an administrator can recover a completion after its safety lease expires'
);
select is(
  (
    select requirement.status
    from public.password_change_requirements requirement
    where requirement.cycle_id='31000000-0000-4000-8000-000000000031'
  ),
  'cancelled',
  'expired abandoned completion is closed before a fresh issuance'
);

select is(
  public.begin_temporary_password_change(
    '31000000-0000-4000-8000-000000000099',
    '31000000-0000-4000-8000-000000000006',
    '31000000-0000-4000-8000-000000000016'
  ),
  null::jsonb,
  'issuance rejects a missing account'
);
select is(
  public.activate_temporary_password_change(
    '31000000-0000-4000-8000-000000000099',
    '31000000-0000-4000-8000-000000000006',
    '31000000-0000-4000-8000-000000000016'
  ),
  false,
  'activation rejects a missing account'
);
select is(
  public.reserve_password_completion(
    '31000000-0000-4000-8000-000000000099',
    '31000000-0000-4000-8000-000000000006',
    '31000000-0000-4000-8000-000000000026',
    'missing-key'
  ),
  false,
  'completion reservation rejects a missing account'
);
select is(
  public.finalize_password_change(
    '31000000-0000-4000-8000-000000000099',
    null,
    null,
    null
  ),
  false,
  'finalization rejects a missing account'
);

select * from finish();
rollback;
