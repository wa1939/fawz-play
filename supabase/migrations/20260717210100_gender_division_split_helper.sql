-- Stage A: owner-only, testable helper for the one-time 2026 gender split.
-- It deliberately does not start/commit a transaction; the caller owns it.

create table if not exists private.gender_division_split_audit (
  source_tournament_id uuid primary key,
  female_tournament_id uuid not null unique,
  sport_id uuid not null,
  sport_key text not null unique,
  source_configuration_hash text not null,
  source_configuration jsonb not null,
  original_tournament_state jsonb not null,
  female_team_id_mapping jsonb not null default '{}'::jsonb,
  participant_count_before integer not null,
  participant_count_after integer not null,
  team_count_before integer not null,
  team_count_after integer not null,
  source_version_after bigint not null,
  female_version_after bigint not null,
  completed_at timestamptz not null default now()
);
revoke all on private.gender_division_split_audit
  from public, anon, authenticated, service_role;

create or replace function private.split_2026_tournaments_by_gender(
  expected_source_hash text,
  expected_original_state jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  approved_source_hash constant text := 'c82b691ed7c3671fc9d50bc9a80babeec16d81a9662798a0501b631301659d23';
  actual_source_hash text;
  source_ids uuid[];
  source_row record;
  old_team record;
  female_tournament_id uuid;
  new_team_id uuid;
  team_mapping jsonb;
  original_row jsonb;
  participant_total_before integer;
  participant_total_after integer;
  team_total_before integer;
  team_total_after integer;
  profile_total_before integer;
  invited_total_before integer;
  auth_total_before integer;
  invalid_count integer;
  expected_version bigint;
begin
  if expected_source_hash is null
     or expected_source_hash !~ '^[0-9a-f]{64}$'
     or expected_source_hash <> approved_source_hash then
    raise exception 'gender split: source configuration hash is not approved';
  end if;
  if not exists (
    select 1 from private.release_maintenance_state s
    where s.singleton and s.active
  ) then
    raise exception 'gender split: release maintenance must be active';
  end if;
  if jsonb_typeof(expected_original_state) <> 'array'
     or jsonb_array_length(expected_original_state) <> 7 then
    raise exception 'gender split: original state must contain exactly seven rows';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(expected_original_state) item
    where jsonb_typeof(item) <> 'object'
       or (select array_agg(key order by key) from jsonb_object_keys(item) key)
          <> array['id','registration_deadline','registration_open','status','version']::text[]
       or not (item ? 'id' and item ? 'registration_open' and item ? 'registration_deadline'
               and item ? 'status' and item ? 'version')
       or (item->>'id') is null
       or (item->>'status') not in ('upcoming','in_progress','completed')
       or jsonb_typeof(item->'registration_open') <> 'boolean'
       or jsonb_typeof(item->'version') <> 'number'
  ) then
    raise exception 'gender split: original state has an invalid schema';
  end if;
  if (select count(distinct (item->>'id')::uuid) from jsonb_array_elements(expected_original_state) item) <> 7 then
    raise exception 'gender split: original state IDs must be unique';
  end if;
  if exists (select 1 from private.gender_division_split_audit) then
    raise exception 'gender split: a prior or partial split audit already exists';
  end if;

  select array_agg(t.id order by t.id) into source_ids
  from public.tournaments t
  join public.sports s on s.id = t.sport_id
  join private.sport_registration_rules r on r.sport_id = t.sport_id
  where t.season_year = 2026
    and t.gender_division is null
    and t.registration_policy is null;

  if coalesce(array_length(source_ids, 1), 0) <> 7 then
    raise exception 'gender split: expected seven unclassified 2026 source tournaments';
  end if;
  if exists (
    select 1 from public.tournaments t join public.sports s on s.id=t.sport_id
    where s.key='bowling'
  ) then
    raise exception 'gender split: Bowling tournament exists';
  end if;
  if exists (
    select 1 from public.tournaments t
    where t.season_year=2026 and t.gender_division is not null
  ) then
    raise exception 'gender split: classified 2026 tournament already exists';
  end if;

  foreach female_tournament_id in array source_ids loop
    perform private.lock_tournament(female_tournament_id);
  end loop;
  perform 1 from public.tournaments where id = any(source_ids) order by id for update;
  perform 1 from public.tournament_teams where tournament_id = any(source_ids) order by tournament_id,id for update;
  perform 1 from public.tournament_participants where tournament_id = any(source_ids) order by tournament_id,id for update;
  perform 1 from public.team_invites where tournament_id = any(source_ids) order by tournament_id,id for update;

  -- The maintenance close must preserve every captured field and increment the
  -- version exactly once only for rows that were open.
  for original_row in select value from jsonb_array_elements(expected_original_state)
  loop
    expected_version := (original_row->>'version')::bigint
      + case when (original_row->>'registration_open')::boolean then 1 else 0 end;
    if not exists (
      select 1 from public.tournaments t
      where t.id=(original_row->>'id')::uuid
        and t.id=any(source_ids)
        and not t.registration_open
        and t.registration_deadline is not distinct from
          case when original_row->'registration_deadline'='null'::jsonb
               then null else (original_row->>'registration_deadline')::timestamptz end
        and t.status::text=original_row->>'status'
        and t.version=expected_version
    ) then
      raise exception 'gender split: maintenance state mismatch for source %', original_row->>'id';
    end if;
  end loop;

  select encode(extensions.digest(convert_to((
    select jsonb_agg(jsonb_build_object(
      'tournament_uuid', t.id,
      'sport_key', s.key,
      'format', t.format,
      'team_size', t.team_size,
      'squad_min', t.squad_min,
      'squad_max', t.squad_max,
      'max_teams', t.max_teams,
      'rules_code', t.rules_code,
      'rules_version', t.rules_version,
      'allow_free_agent', t.allow_free_agent,
      'default_venue', t.default_venue,
      'default_venue_address', t.default_venue_address,
      'default_venue_lat', t.default_venue_lat,
      'default_venue_lng', t.default_venue_lng,
      'starts_on', t.starts_on,
      'ends_on', t.ends_on,
      'format_meta', t.format_meta,
      'status', t.status
    ) order by t.id)::text
    from public.tournaments t
    join public.sports s on s.id=t.sport_id
    where t.id=any(source_ids)
  ), 'UTF8'), 'sha256'), 'hex') into actual_source_hash;
  if actual_source_hash is distinct from expected_source_hash then
    raise exception 'gender split: source configuration drift detected';
  end if;

  -- Fail closed on any dependent competition state that was not explicitly
  -- approved for remapping in this one-time operation.
  select (
    (select count(*) from public.tournament_matches where tournament_id=any(source_ids)) +
    (select count(*) from public.tournament_results where tournament_id=any(source_ids)) +
    (select count(*) from public.match_result_history where tournament_id=any(source_ids)) +
    (select count(*) from public.match_lineup_publications where tournament_id=any(source_ids)) +
    (select count(*) from public.match_lineups where tournament_id=any(source_ids)) +
    (select count(*) from public.tournament_groups where tournament_id=any(source_ids)) +
    (select count(*) from public.fixture_draws where tournament_id=any(source_ids)) +
    (select count(*) from public.tournament_rankings where tournament_id=any(source_ids)) +
    (select count(*) from public.tournament_awards where tournament_id=any(source_ids)) +
    (select count(*) from public.tournament_tiebreak_resolutions where tournament_id=any(source_ids))
  ) into invalid_count;
  if invalid_count <> 0 then
    raise exception 'gender split: unsupported tournament dependencies exist (%)', invalid_count;
  end if;

  if exists (
    select 1 from public.tournament_participants p
    left join public.profiles profile on profile.id=p.user_id
    where p.tournament_id=any(source_ids)
      and profile.gender not in ('male','female')
  ) then
    raise exception 'gender split: participant has null or invalid gender';
  end if;
  if exists (
    select 1
    from public.tournament_teams team
    left join public.profiles captain on captain.id=team.captain_user_id
    left join public.tournament_participants member on member.team_id=team.id
    left join public.profiles member_profile on member_profile.id=member.user_id
    where team.tournament_id=any(source_ids)
    group by team.id, team.captain_user_id, captain.gender
    having (team.captain_user_id is not null and captain.gender not in ('male','female'))
       or count(member.id)=0
       or count(*) filter (where member_profile.gender not in ('male','female')) > 0
       or count(distinct member_profile.gender) <> 1
       or (team.captain_user_id is not null and min(member_profile.gender) is distinct from captain.gender)
  ) then
    raise exception 'gender split: mixed, empty, or unknown-gender team exists';
  end if;
  if exists (
    select 1
    from public.team_invites invite
    join public.tournament_teams team on team.id=invite.team_id and team.tournament_id=invite.tournament_id
    left join public.profiles player on player.id=invite.player_id
    left join public.profiles captain on captain.id=team.captain_user_id
    where invite.tournament_id=any(source_ids)
      and (player.gender not in ('male','female')
        or captain.gender not in ('male','female')
        or player.gender is distinct from captain.gender)
  ) then
    raise exception 'gender split: invite crosses or lacks a team gender';
  end if;

  select count(*) into participant_total_before from public.tournament_participants where tournament_id=any(source_ids);
  select count(*) into team_total_before from public.tournament_teams where tournament_id=any(source_ids);
  select count(*) into profile_total_before from public.profiles;
  select count(*) into invited_total_before from public.invited_guests;
  select count(*) into auth_total_before from auth.users;

  for source_row in
    select t.*, s.key as sport_key,
           r.registration_policy as target_policy,
           r.tournament_format as target_format,
           r.team_size as target_team_size,
           r.squad_min as target_squad_min,
           r.squad_max as target_squad_max,
           (select count(*) from public.tournament_participants p where p.tournament_id=t.id) as source_participant_count,
           (select count(*) from public.tournament_teams team where team.tournament_id=t.id) as source_team_count
    from public.tournaments t
    join public.sports s on s.id=t.sport_id
    join private.sport_registration_rules r on r.sport_id=t.sport_id
    where t.id=any(source_ids)
    order by t.id
  loop
    insert into public.tournaments (
      schedule_item_id, format, team_size, registration_open,
      registration_deadline, allow_free_agent, max_teams, status, created_at,
      sport_id, name_ar, name_en, description_ar, description_en,
      rules_ar, rules_en, prizes_ar, prizes_en, starts_on, ends_on, banner_url,
      default_venue, default_venue_address, default_venue_lat, default_venue_lng,
      format_meta, season_year, roster_locked, squad_min, squad_max,
      rules_code, rules_version, fixture_revision, ranking_revision,
      fixtures_published_at, version, cover_emoji,
      prize_pool_ar, prize_pool_en, prize_1st_ar, prize_1st_en,
      prize_2nd_ar, prize_2nd_en, prize_3rd_ar, prize_3rd_en,
      gender_division, registration_policy
    ) values (
      source_row.schedule_item_id, source_row.target_format, source_row.target_team_size, false,
      source_row.registration_deadline, source_row.target_policy='team_or_free_agent', source_row.max_teams, source_row.status, source_row.created_at,
      source_row.sport_id, source_row.name_ar, source_row.name_en, source_row.description_ar, source_row.description_en,
      source_row.rules_ar, source_row.rules_en, null, null, source_row.starts_on, source_row.ends_on, source_row.banner_url,
      source_row.default_venue, source_row.default_venue_address, source_row.default_venue_lat, source_row.default_venue_lng,
      source_row.format_meta, 2026, source_row.roster_locked, source_row.target_squad_min, source_row.target_squad_max,
      source_row.rules_code, source_row.rules_version, source_row.fixture_revision, source_row.ranking_revision,
      source_row.fixtures_published_at, source_row.version+1, source_row.cover_emoji,
      null, null, null, null, null, null, null, null,
      'female', source_row.target_policy
    ) returning id into female_tournament_id;

    team_mapping := '{}'::jsonb;
    for old_team in
      select team.*
      from public.tournament_teams team
      join public.tournament_participants member on member.team_id=team.id
      join public.profiles profile on profile.id=member.user_id
      where team.tournament_id=source_row.id and profile.gender='female'
      group by team.id
      order by team.id
    loop
      insert into public.tournament_teams (
        tournament_id, name, created_at, captain_user_id, crest_url, pot,
        is_locked, club_code, seed, entry_kind, version
      ) values (
        female_tournament_id, old_team.name, old_team.created_at,
        old_team.captain_user_id, old_team.crest_url, old_team.pot,
        old_team.is_locked, old_team.club_code, old_team.seed,
        old_team.entry_kind, old_team.version+1
      ) returning id into new_team_id;

      update public.tournament_participants
         set tournament_id=female_tournament_id, team_id=new_team_id
       where tournament_id=source_row.id and team_id=old_team.id;
      update public.team_invites
         set tournament_id=female_tournament_id, team_id=new_team_id
       where tournament_id=source_row.id and team_id=old_team.id;
      delete from public.tournament_teams where id=old_team.id;
      team_mapping := team_mapping || jsonb_build_object(old_team.id::text, new_team_id);
    end loop;

    update public.tournament_participants participant
       set tournament_id=female_tournament_id
      from public.profiles profile
     where participant.tournament_id=source_row.id
       and participant.team_id is null
       and profile.id=participant.user_id
       and profile.gender='female';

    update public.tournaments
       set gender_division='male',
           registration_policy=source_row.target_policy,
           format=source_row.target_format,
           team_size=source_row.target_team_size,
           squad_min=source_row.target_squad_min,
           squad_max=source_row.target_squad_max,
           allow_free_agent=(source_row.target_policy='team_or_free_agent'),
           season_year=2026,
           version=version+1
     where id=source_row.id;

    insert into private.gender_division_split_audit (
      source_tournament_id, female_tournament_id, sport_id, sport_key,
      source_configuration_hash, source_configuration, original_tournament_state,
      female_team_id_mapping, participant_count_before, participant_count_after,
      team_count_before, team_count_after, source_version_after, female_version_after
    )
    select source_row.id, female_tournament_id, source_row.sport_id, source_row.sport_key,
           expected_source_hash, jsonb_build_object(
             'format', source_row.format,
             'team_size', source_row.team_size,
             'squad_min', source_row.squad_min,
             'squad_max', source_row.squad_max,
             'allow_free_agent', source_row.allow_free_agent,
             'season_year', source_row.season_year,
             'gender_division', source_row.gender_division,
             'registration_policy', source_row.registration_policy
           ), expected_original_state, team_mapping,
           source_row.source_participant_count,
           (select count(*) from public.tournament_participants where tournament_id in (source_row.id,female_tournament_id)),
           source_row.source_team_count,
           (select count(*) from public.tournament_teams where tournament_id in (source_row.id,female_tournament_id)),
           (select version from public.tournaments where id=source_row.id),
           (select version from public.tournaments where id=female_tournament_id);
  end loop;

  select count(*) into participant_total_after
  from public.tournament_participants p
  join public.tournaments t on t.id=p.tournament_id
  where t.season_year=2026;
  select count(*) into team_total_after
  from public.tournament_teams team
  join public.tournaments t on t.id=team.tournament_id
  where t.season_year=2026;

  if participant_total_after <> participant_total_before or team_total_after <> team_total_before then
    raise exception 'gender split: participant/team totals changed';
  end if;
  if (select count(*) from public.profiles) <> profile_total_before
     or (select count(*) from public.invited_guests) <> invited_total_before
     or (select count(*) from auth.users) <> auth_total_before then
    raise exception 'gender split: athlete/auth totals changed';
  end if;
  if (select count(*) from public.tournaments where season_year=2026) <> 14
     or exists (
       select sport_id from public.tournaments where season_year=2026
       group by sport_id having count(*)<>2 or count(distinct gender_division)<>2
     ) then
    raise exception 'gender split: expected one men and one women row for seven sports';
  end if;
  if (select count(*) from public.sports) <> 8
     or not exists (select 1 from public.sports where key='bowling')
     or exists (
       select 1 from public.tournaments t join public.sports s on s.id=t.sport_id
       where s.key='bowling'
     ) then
    raise exception 'gender split: sport catalog/Bowling postcondition failed';
  end if;
  if exists (
    select 1 from public.tournament_participants p
    join public.profiles profile on profile.id=p.user_id
    join public.tournaments t on t.id=p.tournament_id
    where profile.gender is distinct from t.gender_division
  ) or exists (
    select 1 from public.tournament_teams team
    join public.profiles captain on captain.id=team.captain_user_id
    join public.tournaments t on t.id=team.tournament_id
    where captain.gender is distinct from t.gender_division
  ) or exists (
    select 1 from public.team_invites invite
    join public.profiles player on player.id=invite.player_id
    join public.tournaments t on t.id=invite.tournament_id
    where player.gender is distinct from t.gender_division
  ) then
    raise exception 'gender split: division mismatch remains';
  end if;
  if exists (
    select 1 from public.tournaments
    where prizes_ar is not null or prizes_en is not null
       or prize_pool_ar is not null or prize_pool_en is not null
       or prize_1st_ar is not null or prize_1st_en is not null
       or prize_2nd_ar is not null or prize_2nd_en is not null
       or prize_3rd_ar is not null or prize_3rd_en is not null
  ) then
    raise exception 'gender split: prize values must remain null';
  end if;
  if (select count(*) from private.gender_division_split_audit) <> 7 then
    raise exception 'gender split: incomplete audit';
  end if;
end;
$$;

revoke all on function private.split_2026_tournaments_by_gender(text, jsonb)
  from public, anon, authenticated, service_role;

comment on function private.split_2026_tournaments_by_gender(text, jsonb) is
  'Owner-only one-time structural split. Caller must wrap it in a transaction.';
