begin;
select plan(24);

-- This rolled-back test reconstructs the legacy pre-Plan-012 mixed Bowling
-- state. Production keeps both guards enabled.
alter table public.tournaments disable trigger validate_tournament_matrix;
alter table public.tournament_participants disable trigger validate_participant_gender;

select has_function(
  'private',
  'retire_approved_bowling_tournament',
  array['text'],
  'the exact Bowling retirement helper exists'
);
select ok(
  not exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) privilege
    where p.oid = 'private.retire_approved_bowling_tournament(text)'::regprocedure
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute the helper'
);
select ok(not has_function_privilege('anon', 'private.retire_approved_bowling_tournament(text)', 'execute'), 'anon cannot execute the helper');
select ok(not has_function_privilege('authenticated', 'private.retire_approved_bowling_tournament(text)', 'execute'), 'authenticated cannot execute the helper');
select ok(not has_function_privilege('service_role', 'private.retire_approved_bowling_tournament(text)', 'execute'), 'service_role cannot execute the helper');

select is(
  (
    select count(*)::integer
    from public.tournaments
    where num_nonnulls(
      prizes_ar, prizes_en, prize_pool_ar, prize_pool_en,
      prize_1st_ar, prize_1st_en, prize_2nd_ar, prize_2nd_en,
      prize_3rd_ar, prize_3rd_en
    ) > 0
  ),
  0,
  'the forward migration clears every legacy prize field'
);

select is(
  (
    select target_tournaments_deleted::integer
    from private.retire_approved_bowling_tournament(repeat('0', 64))
  ),
  0,
  'an absent approved target is a replay-safe no-op'
);

create temporary table plan011_users as
select
  tests.create_user('plan011-male@example.test') as male_id,
  tests.create_user('plan011-female@example.test') as female_id,
  tests.create_user('plan011-extra@example.test') as extra_id;

update public.profiles p
set gender = case
  when p.id = u.female_id then 'female'
  else 'male'
end
from plan011_users u
where p.id in (u.male_id, u.female_id, u.extra_id);

create function pg_temp.plan011_seed_target(
  p_name_en text default 'Bowling Tournament',
  p_name_ar text default 'بطولة البولينج',
  p_sport_key text default 'bowling',
  p_participant_count integer default 2,
  p_with_dependent boolean default false,
  p_keep_other_bowling boolean default false
)
returns text
language plpgsql
as $$
declare
  v_target constant uuid := '649bb97b-8c4d-4776-a5a4-3168425fcb12';
  v_sport_id uuid;
  v_hash text;
begin
  delete from public.tournaments where id = v_target;
  if not p_keep_other_bowling then
    delete from public.tournaments
    where sport_id = (select id from public.sports where key = 'bowling');
  end if;

  select id into strict v_sport_id from public.sports where key = p_sport_key;
  insert into public.tournaments(id, sport_id, name_en, name_ar, format, rules_code,
    team_size,squad_min,squad_max,allow_free_agent,season_year,gender_division,registration_policy)
  values (v_target, v_sport_id, p_name_en, p_name_ar, 'solo', 'manual_ranked_event',
    1,1,1,false,2026,'male','individual');

  if p_keep_other_bowling then
    insert into public.tournaments(id, sport_id, name_en, name_ar, format, rules_code,
      team_size,squad_min,squad_max,allow_free_agent,season_year,gender_division,registration_policy)
    values (
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      (select id from public.sports where key = 'bowling'),
      'Other Bowling Tournament',
      'بطولة بولينج أخرى',
      'solo',
      'manual_ranked_event',1,1,1,false,2026,'female','individual'
    );
  end if;

  if p_participant_count >= 1 then
    insert into public.tournament_participants(id, tournament_id, user_id, is_free_agent)
    select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v_target, male_id, true from plan011_users;
  end if;
  if p_participant_count >= 2 then
    insert into public.tournament_participants(id, tournament_id, user_id, is_free_agent)
    select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', v_target, female_id, true from plan011_users;
  end if;
  if p_participant_count >= 3 then
    insert into public.tournament_participants(id, tournament_id, user_id, is_free_agent)
    select 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', v_target, extra_id, true from plan011_users;
  end if;

  if p_with_dependent then
    insert into public.tournament_awards(tournament_id, award_type)
    values (v_target, 'mvp');
  end if;

  select encode(
    extensions.digest(
      convert_to(
        coalesce(
          string_agg(lower(tp.id::text), ',' order by lower(tp.id::text)),
          ''
        ),
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  )
  into v_hash
  from public.tournament_participants tp
  where tp.tournament_id = v_target;

  return v_hash;
end;
$$;

do $$ begin perform pg_temp.plan011_seed_target(); end $$;
select throws_ok(
  $$select * from private.retire_approved_bowling_tournament('not-a-sha256')$$,
  '22023',
  'PLAN011_INVALID_PARTICIPANT_HASH',
  'malformed participant hashes fail closed'
);
select throws_ok(
  $$select * from private.retire_approved_bowling_tournament(repeat('f', 64))$$,
  'P0001',
  'PLAN011_PARTICIPANT_HASH_MISMATCH',
  'a changed participant digest fails closed'
);

select throws_ok(
  format('select * from private.retire_approved_bowling_tournament(%L)', pg_temp.plan011_seed_target('Wrong name', 'بطولة البولينج')),
  'P0001',
  'PLAN011_TARGET_FINGERPRINT_MISMATCH',
  'a changed target name fails closed'
);

select throws_ok(
  format('select * from private.retire_approved_bowling_tournament(%L)', pg_temp.plan011_seed_target('Bowling Tournament', 'بطولة البولينج', 'football')),
  'P0001',
  'PLAN011_TARGET_FINGERPRINT_MISMATCH',
  'a changed target sport fails closed'
);

select throws_ok(
  format('select * from private.retire_approved_bowling_tournament(%L)', pg_temp.plan011_seed_target('Bowling Tournament', 'بطولة البولينج', 'bowling', 2, false, true)),
  'P0001',
  'PLAN011_MULTIPLE_BOWLING_TOURNAMENTS',
  'multiple Bowling tournaments fail closed'
);

select throws_ok(
  format('select * from private.retire_approved_bowling_tournament(%L)', pg_temp.plan011_seed_target('Bowling Tournament', 'بطولة البولينج', 'bowling', 1)),
  'P0001',
  'PLAN011_PARTICIPANT_COUNT_MISMATCH',
  'a changed participant count fails closed'
);

select throws_ok(
  format('select * from private.retire_approved_bowling_tournament(%L)', pg_temp.plan011_seed_target('Bowling Tournament', 'بطولة البولينج', 'bowling', 2, true)),
  'P0001',
  'PLAN011_DEPENDENTS_PRESENT',
  'an operational or audit dependent fails closed'
);

create temporary table plan011_before as
select
  (select count(*) from auth.users) as auth_count,
  (select count(*) from public.profiles) as profile_count,
  (select count(*) from public.invited_guests) as invited_count,
  (
    select encode(
      extensions.digest(
        convert_to(
          coalesce(string_agg((to_jsonb(t) - array[
            'prizes_ar','prizes_en','prize_pool_ar','prize_pool_en',
            'prize_1st_ar','prize_1st_en','prize_2nd_ar','prize_2nd_en',
            'prize_3rd_ar','prize_3rd_en','registration_open',
            'registration_deadline','version'
          ]::text[])::text, ',' order by t.id), ''),
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    )
    from public.tournaments t
    where t.id <> '649bb97b-8c4d-4776-a5a4-3168425fcb12'
  ) as non_target_fingerprint;

create temporary table plan011_success_hash as
select pg_temp.plan011_seed_target() as value;

select lives_ok(
  format(
    'create temporary table plan011_result as select * from private.retire_approved_bowling_tournament(%L)',
    (select value from plan011_success_hash)
  ),
  'the exact approved target and its two participants can be retired'
);

select is((select target_tournaments_deleted::integer from plan011_result), 1, 'exactly one tournament is reported deleted');
select is((select participant_rows_deleted::integer from plan011_result), 2, 'exactly two participants are reported deleted');
select is((select count(*)::integer from public.tournaments where id='649bb97b-8c4d-4776-a5a4-3168425fcb12'), 0, 'the approved target is gone');
select is((select count(*)::integer from public.tournament_participants where tournament_id='649bb97b-8c4d-4776-a5a4-3168425fcb12'), 0, 'only the approved participant dependents are gone');
select is((select count(*)::integer from public.sports where key='bowling'), 1, 'the Bowling sport catalog row remains');
select is((select count(*) from auth.users), (select auth_count from plan011_before), 'auth users are unchanged by the helper');
select is((select count(*) from public.profiles), (select profile_count from plan011_before), 'profiles are unchanged by the helper');
select is((select count(*) from public.invited_guests), (select invited_count from plan011_before), 'invited athletes are unchanged by the helper');
select is(
  (
    select encode(
      extensions.digest(
        convert_to(
          coalesce(string_agg((to_jsonb(t) - array[
            'prizes_ar','prizes_en','prize_pool_ar','prize_pool_en',
            'prize_1st_ar','prize_1st_en','prize_2nd_ar','prize_2nd_en',
            'prize_3rd_ar','prize_3rd_en','registration_open',
            'registration_deadline','version'
          ]::text[])::text, ',' order by t.id), ''),
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    )
    from public.tournaments t
    where t.id <> '649bb97b-8c4d-4776-a5a4-3168425fcb12'
  ),
  (select non_target_fingerprint from plan011_before),
  'non-target immutable tournament data is unchanged'
);

select * from finish();
rollback;
