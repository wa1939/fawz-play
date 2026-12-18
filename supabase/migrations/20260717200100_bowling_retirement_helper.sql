-- Owner-only helper for the reviewed, one-time Bowling retirement operation.
-- This function deliberately does not own a transaction; the reviewed psql
-- wrapper supplies the transaction and the private participant digest.
create or replace function private.retire_approved_bowling_tournament(
  expected_participant_hash text
)
returns table(
  target_tournaments_deleted bigint,
  participant_rows_deleted bigint
)
language plpgsql
set search_path = ''
as $$
declare
  approved_tournament_id constant uuid := '649bb97b-8c4d-4776-a5a4-3168425fcb12';
  approved_name_en constant text := 'Bowling Tournament';
  approved_name_ar constant text := 'بطولة البولينج';
  target_row record;
  dependent_table record;
  locked_row record;
  dependent_count bigint := 0;
  participant_count bigint;
  male_count bigint;
  female_count bigint;
  actual_participant_hash text;
  bowling_tournament_count bigint;
  auth_count_before bigint;
  profile_count_before bigint;
  invited_count_before bigint;
  auth_count_after bigint;
  profile_count_after bigint;
  invited_count_after bigint;
  non_target_fingerprint_before text;
  non_target_fingerprint_after text;
begin
  -- Match the first lock acquired by every player registration mutation.
  perform private.lock_tournament(approved_tournament_id);

  select t.id, t.name_en, t.name_ar, s.key as sport_key
  into target_row
  from public.tournaments t
  left join public.sports s on s.id = t.sport_id
  where t.id = approved_tournament_id
  for update of t;

  if not found then
    return query select 0::bigint, 0::bigint;
    return;
  end if;

  if target_row.sport_key is distinct from 'bowling'
     or target_row.name_en is distinct from approved_name_en
     or target_row.name_ar is distinct from approved_name_ar then
    raise exception 'PLAN011_TARGET_FINGERPRINT_MISMATCH';
  end if;

  select count(*) into bowling_tournament_count
  from public.tournaments t
  join public.sports s on s.id = t.sport_id
  where s.key = 'bowling';

  if bowling_tournament_count <> 1 then
    raise exception 'PLAN011_MULTIPLE_BOWLING_TOURNAMENTS';
  end if;

  -- Lock participant rows next, matching the documented registration order.
  perform 1
  from public.tournament_participants tp
  where tp.tournament_id = approved_tournament_id
  order by tp.id
  for update;

  -- Then lock and count every other public base table carrying tournament_id
  -- in alphabetical table order. This covers all known FK dependents and also
  -- fails closed if a future direct dependent is added before this operation.
  for dependent_table in
    select t.table_name
    from information_schema.tables t
    join information_schema.columns c
      on c.table_schema = t.table_schema
     and c.table_name = t.table_name
    where t.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.column_name = 'tournament_id'
      and t.table_name not in ('tournaments', 'tournament_participants')
    order by t.table_name
  loop
    for locked_row in execute format(
      'select 1 from public.%I where tournament_id = $1 for update',
      dependent_table.table_name
    ) using approved_tournament_id
    loop
      dependent_count := dependent_count + 1;
    end loop;
  end loop;

  if dependent_count <> 0 then
    raise exception 'PLAN011_DEPENDENTS_PRESENT';
  end if;

  select
    count(*),
    count(*) filter (where p.gender = 'male'),
    count(*) filter (where p.gender = 'female')
  into participant_count, male_count, female_count
  from public.tournament_participants tp
  left join public.profiles p on p.id = tp.user_id
  where tp.tournament_id = approved_tournament_id;

  if participant_count <> 2 then
    raise exception 'PLAN011_PARTICIPANT_COUNT_MISMATCH';
  end if;
  if male_count <> 1 or female_count <> 1 then
    raise exception 'PLAN011_PARTICIPANT_GENDER_MISMATCH';
  end if;

  if expected_participant_hash is null
     or expected_participant_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'PLAN011_INVALID_PARTICIPANT_HASH' using errcode = '22023';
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
  into actual_participant_hash
  from public.tournament_participants tp
  where tp.tournament_id = approved_tournament_id;

  if actual_participant_hash is distinct from expected_participant_hash then
    raise exception 'PLAN011_PARTICIPANT_HASH_MISMATCH';
  end if;

  select count(*) into auth_count_before from auth.users;
  select count(*) into profile_count_before from public.profiles;
  select count(*) into invited_count_before from public.invited_guests;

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
  into non_target_fingerprint_before
  from public.tournaments t
  where t.id <> approved_tournament_id;

  delete from public.tournament_participants
  where tournament_id = approved_tournament_id;
  get diagnostics participant_rows_deleted = row_count;

  delete from public.tournaments
  where id = approved_tournament_id;
  get diagnostics target_tournaments_deleted = row_count;

  if participant_rows_deleted <> 2 or target_tournaments_deleted <> 1 then
    raise exception 'PLAN011_DELETE_POSTCONDITION_FAILED';
  end if;

  select count(*) into auth_count_after from auth.users;
  select count(*) into profile_count_after from public.profiles;
  select count(*) into invited_count_after from public.invited_guests;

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
  into non_target_fingerprint_after
  from public.tournaments t
  where t.id <> approved_tournament_id;

  if auth_count_after <> auth_count_before
     or profile_count_after <> profile_count_before
     or invited_count_after <> invited_count_before then
    raise exception 'PLAN011_PEOPLE_POSTCONDITION_FAILED';
  end if;
  if non_target_fingerprint_after is distinct from non_target_fingerprint_before then
    raise exception 'PLAN011_NON_TARGET_POSTCONDITION_FAILED';
  end if;
  if (select count(*) from public.sports where key = 'bowling') <> 1 then
    raise exception 'PLAN011_SPORT_POSTCONDITION_FAILED';
  end if;

  return next;
end;
$$;

revoke all on function private.retire_approved_bowling_tournament(text)
  from public, anon, authenticated, service_role;

comment on function private.retire_approved_bowling_tournament(text) is
  'Owner-only, fail-closed helper for the approved Plan 011 Bowling retirement.';
