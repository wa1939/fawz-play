begin;
select plan(44);

select has_column('public','login_otps','reservation_id','OTP rows have an opaque verification reservation');
select has_column('public','login_otps','reserved_at','OTP reservations have a bounded start time');
select has_function('public','reserve_login_otp',array['text','text','uuid'],'OTP reservation command exists');
select has_function('public','finalize_login_otp_reservation',array['uuid','uuid','boolean'],'OTP reservation finalizer exists');
select has_function('public','mark_password_set',array[]::text[],'password completion command exists');

select ok(
  not coalesce(has_function_privilege(
    'anon',to_regprocedure('public.reserve_login_otp(text,text,uuid)'),'execute'
  ),false),
  'anonymous clients cannot reserve OTPs directly'
);
select ok(
  not coalesce(has_function_privilege(
    'authenticated',to_regprocedure('public.reserve_login_otp(text,text,uuid)'),'execute'
  ),false),
  'authenticated clients cannot reserve OTPs directly'
);
select ok(
  coalesce(has_function_privilege(
    'service_role',to_regprocedure('public.reserve_login_otp(text,text,uuid)'),'execute'
  ),false),
  'only trusted Edge orchestration can reserve OTPs'
);
select ok(
  not coalesce(has_function_privilege(
    'anon',to_regprocedure('public.finalize_login_otp_reservation(uuid,uuid,boolean)'),'execute'
  ),false),
  'anonymous clients cannot finalize OTPs directly'
);
select ok(
  not coalesce(has_function_privilege(
    'authenticated',to_regprocedure('public.finalize_login_otp_reservation(uuid,uuid,boolean)'),'execute'
  ),false),
  'authenticated clients cannot finalize OTPs directly'
);
select ok(
  coalesce(has_function_privilege(
    'service_role',to_regprocedure('public.finalize_login_otp_reservation(uuid,uuid,boolean)'),'execute'
  ),false),
  'only trusted Edge orchestration can finalize OTPs'
);
select ok(
  has_table_privilege('service_role','public.user_roles','select')
  and has_table_privilege('service_role','public.user_roles','insert')
  and has_table_privilege('service_role','public.user_roles','update')
  and not has_table_privilege('service_role','public.user_roles','delete'),
  'service orchestration has the minimum role-management table privileges'
);
select ok(
  not has_table_privilege('anon','public.user_roles','select')
  and not has_table_privilege('anon','public.user_roles','insert')
  and not has_table_privilege('anon','public.user_roles','update')
  and not has_table_privilege('anon','public.user_roles','delete'),
  'anonymous callers retain no user-role data privileges'
);
select ok(
  not has_table_privilege('authenticated','public.user_roles','select')
  and not has_table_privilege('authenticated','public.user_roles','insert')
  and not has_table_privilege('authenticated','public.user_roles','update')
  and not has_table_privilege('authenticated','public.user_roles','delete'),
  'authenticated callers retain no direct user-role data privileges'
);
select ok(
  coalesce((
    select pg_get_functiondef(procedure.oid) ~* 'for update'
      and pg_get_functiondef(procedure.oid) ~*
        'v_next_attempts[[:space:]]*:=[[:space:]]*v_otp.attempts[[:space:]]*[+][[:space:]]*1'
    from pg_proc procedure
    where procedure.oid=to_regprocedure('public.reserve_login_otp(text,text,uuid)')
  ),false),
  'OTP attempt accounting locks the row and increments from the locked value'
);
select ok(
  coalesce((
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
  ),false),
  'password completion remains a hardened security-definer command'
);
select is(
  (
    select count(*)::integer
    from pg_trigger trigger
    where trigger.tgrelid='public.profiles'::regclass
      and trigger.tgname='claim_football_roster_reservations_after_activation'
      and not trigger.tgisinternal
  ),
  1,
  'exactly one reservation-link trigger is installed'
);
select ok(
  (
    select
      pg_get_triggerdef(trigger.oid) ilike '%after update of activated_at%'
      and pg_get_triggerdef(trigger.oid) ilike '%old.activated_at is null%'
      and pg_get_triggerdef(trigger.oid) ilike '%new.activated_at is not null%'
    from pg_trigger trigger
    where trigger.tgrelid='public.profiles'::regclass
      and trigger.tgname='claim_football_roster_reservations_after_activation'
      and not trigger.tgisinternal
  ),
  'reservation linking is limited to the first activation transition'
);

create temporary table lifecycle_activation_fixture as
select
  tests.create_user('lifecycle-owner@example.test','male') as owner_user_id,
  tests.create_user('lifecycle-pending@example.test','male') as pending_user_id;

update public.profiles profile
set activated_at=now(),project_start_date=current_date-interval '1 year'
from lifecycle_activation_fixture fixture
where profile.id=fixture.owner_user_id;

update public.profiles profile
set activated_at=null,must_change_password=true,project_start_date=current_date-interval '1 year'
from lifecycle_activation_fixture fixture
where profile.id=fixture.pending_user_id;

update auth.users auth_user
set last_sign_in_at=clock_timestamp()
from lifecycle_activation_fixture fixture
where auth_user.id=fixture.pending_user_id;

select is(
  (
    select public.begin_temporary_password_change(
      pending_user_id,
      '27000000-0000-4000-8000-000000000009',
      '27000000-0000-4000-8000-000000000019'
    )->>'status'
    from lifecycle_activation_fixture
  ),
  'updating',
  'pending activation prepares a cycle-bound Auth attempt'
);
update auth.users auth_user
set encrypted_password='local-test-password-changed'
from lifecycle_activation_fixture fixture
where auth_user.id=fixture.pending_user_id;

select is(
  (
    select profile.activated_at
    from public.profiles profile
    join lifecycle_activation_fixture fixture
      on fixture.pending_user_id=profile.id
  ),
  null::timestamptz,
  'legacy Auth sign-in triggers cannot activate before guarded password completion'
);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
values(
  '27000000-0000-4000-8000-000000000001',
  (select id from public.sports where key='football'),
  'Account Lifecycle Fixture','team',11,16,16,true,
  18,'upcoming','football_balanced_league_playoffs',2096,'male','team_or_free_agent'
);

insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select
  '27000000-0000-4000-8000-000000000002',
  '27000000-0000-4000-8000-000000000001',
  'Account Lifecycle FC',owner_user_id,owner_user_id,'team',false,0
from lifecycle_activation_fixture;

insert into public.tournament_roster_reservations(
  tournament_id,team_id,invited_guest_id,team_role,position,selected_by_user_id
)
select
  '27000000-0000-4000-8000-000000000001',
  '27000000-0000-4000-8000-000000000002',
  athlete.id,'starter','CB',fixture.owner_user_id
from lifecycle_activation_fixture fixture
join public.profiles profile on profile.id=fixture.pending_user_id
join public.invited_guests athlete on lower(trim(athlete.email))=lower(trim(profile.email));

select lives_ok(
  $$do $flow$
    declare v_user_id uuid;
    begin
      select pending_user_id into v_user_id
      from lifecycle_activation_fixture;
      if not public.activate_temporary_password_change(
        v_user_id,
        '27000000-0000-4000-8000-000000000009',
        '27000000-0000-4000-8000-000000000019'
      ) then raise exception 'activation failed'; end if;
      if not public.reserve_password_completion(
        v_user_id,
        '27000000-0000-4000-8000-000000000009',
        '27000000-0000-4000-8000-000000000029',
        'pending-lifecycle-key'
      ) then raise exception 'reservation failed'; end if;
      if not public.finalize_password_change(
        v_user_id,
        '27000000-0000-4000-8000-000000000009',
        '27000000-0000-4000-8000-000000000029',
        'pending-lifecycle-key'
      ) then raise exception 'finalization failed'; end if;
    end
  $flow$;$$,
  'trusted password completion activates a roster-backed profile'
);

select is(
  (
    select (profile.activated_at is not null)::text||':'||profile.must_change_password::text
    from public.profiles profile
    join lifecycle_activation_fixture fixture on fixture.pending_user_id=profile.id
  ),
  'true:false',
  'first completion sets activation and clears the force-change flag'
);
select is(
  (
    select
      (select count(*) from public.tournament_roster_reservations reservation
       join public.invited_guests athlete on athlete.id=reservation.invited_guest_id
       join public.profiles profile on lower(trim(profile.email))=lower(trim(athlete.email))
       where profile.id=fixture.pending_user_id)::text
      ||':'||
      (select count(*) from public.tournament_participants participant
       where participant.tournament_id='27000000-0000-4000-8000-000000000001'
         and participant.user_id=fixture.pending_user_id)::text
    from lifecycle_activation_fixture fixture
  ),
  '0:1',
  'first activation claims the pending Football reservation once'
);
select is(
  (select version from public.tournament_teams where id='27000000-0000-4000-8000-000000000002'),
  1::bigint,
  'the first activation emits one team version transition'
);

select tests.authenticate_as(pending_user_id) from lifecycle_activation_fixture;
select lives_ok(
  $$select public.mark_password_set()$$,
  'password completion replay is an idempotent success'
);
reset role;

select is(
  (
    select count(*)::integer
    from public.tournament_participants participant
    join lifecycle_activation_fixture fixture on fixture.pending_user_id=participant.user_id
    where participant.tournament_id='27000000-0000-4000-8000-000000000001'
  ),
  1,
  'completion replay does not duplicate the linked participant'
);
select is(
  (select version from public.tournament_teams where id='27000000-0000-4000-8000-000000000002'),
  1::bigint,
  'completion replay does not fire the activation-link transition again'
);

create temporary table lifecycle_invalid_roster as
select tests.create_user('lifecycle-missing-roster@example.test','female') as user_id;
delete from public.invited_guests athlete
using public.profiles profile,lifecycle_invalid_roster fixture
where profile.id=fixture.user_id
  and lower(trim(athlete.email))=lower(trim(profile.email));
select tests.authenticate_as(user_id) from lifecycle_invalid_roster;
select throws_ok(
  $$select public.mark_password_set()$$,
  '42501',
  'ACCOUNT_ACTIVATION_NOT_ROSTERED',
  'a profile without an authoritative roster row cannot activate'
);
reset role;

create temporary table lifecycle_active_replay as
select tests.create_user('lifecycle-active-replay@example.test','female') as user_id;
update public.profiles profile
set activated_at=now(),must_change_password=true
from lifecycle_active_replay fixture
where profile.id=fixture.user_id;
select is(
  (
    select public.begin_temporary_password_change(
      user_id,
      '27000000-0000-4000-8000-000000000010',
      '27000000-0000-4000-8000-000000000020'
    )->>'status'
    from lifecycle_active_replay
  ),
  'updating',
  'active forced-change accounts prepare a cycle-bound Auth attempt'
);
update auth.users auth_user
set encrypted_password='local-test-active-password-changed'
from lifecycle_active_replay fixture
where auth_user.id=fixture.user_id;
delete from public.invited_guests athlete
using public.profiles profile,lifecycle_active_replay fixture
where profile.id=fixture.user_id
  and lower(trim(athlete.email))=lower(trim(profile.email));
select lives_ok(
  $$do $flow$
    declare v_user_id uuid;
    begin
      select user_id into v_user_id from lifecycle_active_replay;
      if not public.activate_temporary_password_change(
        v_user_id,
        '27000000-0000-4000-8000-000000000010',
        '27000000-0000-4000-8000-000000000020'
      ) then raise exception 'activation failed'; end if;
      if not public.reserve_password_completion(
        v_user_id,
        '27000000-0000-4000-8000-000000000010',
        '27000000-0000-4000-8000-000000000030',
        'active-lifecycle-key'
      ) then raise exception 'reservation failed'; end if;
      if not public.finalize_password_change(
        v_user_id,
        '27000000-0000-4000-8000-000000000010',
        '27000000-0000-4000-8000-000000000030',
        'active-lifecycle-key'
      ) then raise exception 'finalization failed'; end if;
    end
  $flow$;$$,
  'an interrupted prepared cycle can complete without reactivation'
);
select is(
  (
    select profile.must_change_password
    from public.profiles profile
    join lifecycle_active_replay fixture on fixture.user_id=profile.id
  ),
  false,
  'active-account completion still clears the force-change flag'
);

create or replace function pg_temp.reserve_outcome(
  p_email text,p_hash text,p_reservation uuid
) returns text
language plpgsql
as $$
declare result text;
begin
  if to_regprocedure('public.reserve_login_otp(text,text,uuid)') is null then
    return 'function_missing';
  end if;
  execute
    'select outcome from public.reserve_login_otp($1,$2,$3)'
    into result
    using p_email,p_hash,p_reservation;
  return result;
end
$$;

create or replace function pg_temp.finalize_otp(
  p_otp_id uuid,p_reservation uuid,p_consume boolean
) returns boolean
language plpgsql
as $$
declare result boolean;
begin
  if to_regprocedure('public.finalize_login_otp_reservation(uuid,uuid,boolean)') is null then
    return false;
  end if;
  execute
    'select public.finalize_login_otp_reservation($1,$2,$3)'
    into result
    using p_otp_id,p_reservation,p_consume;
  return result;
end
$$;

insert into public.login_otps(id,email,code_hash,expires_at)
values(
  '27000000-0000-4000-8000-000000000010',
  'lifecycle-attempts@example.test',
  'expected-hash',
  now()+interval '10 minutes'
);

select is(
  pg_temp.reserve_outcome(
    'lifecycle-attempts@example.test','wrong-hash',
    '27000000-0000-4000-8000-000000000011'
  ),
  'invalid',
  'a wrong OTP increments one attempt without reserving'
);
do $$
begin
  perform pg_temp.reserve_outcome(
    'lifecycle-attempts@example.test','wrong-hash',
    '27000000-0000-4000-8000-000000000012'
  );
  perform pg_temp.reserve_outcome(
    'lifecycle-attempts@example.test','wrong-hash',
    '27000000-0000-4000-8000-000000000013'
  );
  perform pg_temp.reserve_outcome(
    'lifecycle-attempts@example.test','wrong-hash',
    '27000000-0000-4000-8000-000000000014'
  );
end
$$;
select is(
  (
    select attempts::text||':'||(used_at is null)::text
    from public.login_otps
    where id='27000000-0000-4000-8000-000000000010'
  ),
  '4:true',
  'four serialized wrong submissions retain every increment without early lockout'
);
select is(
  pg_temp.reserve_outcome(
    'lifecycle-attempts@example.test','wrong-hash',
    '27000000-0000-4000-8000-000000000015'
  ),
  'locked',
  'the fifth wrong submission locks at the exact attempt limit'
);
select is(
  (
    select attempts::text||':'||(used_at is not null)::text
    from public.login_otps
    where id='27000000-0000-4000-8000-000000000010'
  ),
  '5:true',
  'lockout persists the exact attempt count and consumes the OTP'
);

insert into public.login_otps(id,email,code_hash,expires_at)
values(
  '27000000-0000-4000-8000-000000000020',
  'lifecycle-reservation@example.test',
  'expected-hash',
  now()+interval '10 minutes'
);

select is(
  pg_temp.reserve_outcome(
    'lifecycle-reservation@example.test','expected-hash',
    '27000000-0000-4000-8000-000000000021'
  ),
  'reserved',
  'the first correct submission wins the verification reservation'
);
select is(
  pg_temp.reserve_outcome(
    'lifecycle-reservation@example.test','expected-hash',
    '27000000-0000-4000-8000-000000000022'
  ),
  'busy',
  'a concurrent correct submission cannot become a second winner'
);
select is(
  pg_temp.finalize_otp(
    '27000000-0000-4000-8000-000000000020',
    '27000000-0000-4000-8000-000000000021',
    false
  ),
  true,
  'link-generation failure can release the winning reservation'
);
select is(
  pg_temp.reserve_outcome(
    'lifecycle-reservation@example.test','expected-hash',
    '27000000-0000-4000-8000-000000000023'
  ),
  'reserved',
  'a released OTP remains retryable after link-generation failure'
);
select is(
  pg_temp.finalize_otp(
    '27000000-0000-4000-8000-000000000020',
    '27000000-0000-4000-8000-000000000099',
    true
  ),
  false,
  'a non-winning reservation cannot consume the OTP'
);
select is(
  pg_temp.finalize_otp(
    '27000000-0000-4000-8000-000000000020',
    '27000000-0000-4000-8000-000000000023',
    true
  ),
  true,
  'the winning reservation consumes only after link generation succeeds'
);
select ok(
  (select used_at is not null from public.login_otps where id='27000000-0000-4000-8000-000000000020'),
  'successful finalization permanently consumes the OTP once'
);
select is(
  pg_temp.reserve_outcome(
    'lifecycle-reservation@example.test','expected-hash',
    '27000000-0000-4000-8000-000000000024'
  ),
  'missing',
  'a consumed OTP cannot be reserved again'
);

insert into public.login_otps(id,email,code_hash,expires_at)
values(
  '27000000-0000-4000-8000-000000000030',
  'lifecycle-expired@example.test',
  'expected-hash',
  now()-interval '1 minute'
);
select is(
  pg_temp.reserve_outcome(
    'lifecycle-expired@example.test','expected-hash',
    '27000000-0000-4000-8000-000000000031'
  ),
  'expired',
  'expired OTPs never enter verification'
);

select * from finish();
rollback;
