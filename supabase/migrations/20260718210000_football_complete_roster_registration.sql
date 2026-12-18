-- Task 1 of the atomic Football complete-roster migration: opaque imported
-- athlete identities, explicit team ownership, and inactive reservations.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

do $$
declare
  v_auth_user_count bigint;
  v_profile_count bigint;
  v_invited_athlete_count bigint;
  v_team_count bigint;
  v_participant_count bigint;
  v_reservation_count bigint := 0;
begin
  select count(*) into v_auth_user_count from auth.users;
  select count(*) into v_profile_count from public.profiles;
  select count(*) into v_invited_athlete_count from public.invited_guests;
  select count(*) into v_team_count from public.tournament_teams;
  select count(*) into v_participant_count from public.tournament_participants;

  if to_regclass('public.tournament_roster_reservations') is not null then
    execute 'select count(*) from public.tournament_roster_reservations'
      into v_reservation_count;
  end if;

  if exists (
    select lower(trim(email))
    from public.invited_guests
    group by lower(trim(email))
    having count(*) > 1
  ) then
    raise exception 'football roster migration: duplicate normalized invited athlete email';
  end if;

  alter table public.invited_guests
    add column if not exists id uuid default gen_random_uuid();
  update public.invited_guests set id=gen_random_uuid() where id is null;
  alter table public.invited_guests alter column id set default gen_random_uuid();
  alter table public.invited_guests alter column id set not null;

  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.invited_guests'::regclass
      and conname='invited_guests_id_key'
  ) then
    alter table public.invited_guests
      add constraint invited_guests_id_key unique(id);
  end if;

  create unique index if not exists invited_guests_normalized_email_key
    on public.invited_guests(lower(trim(email)));

  alter table public.tournament_teams
    add column if not exists owner_user_id uuid;

  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.tournament_teams'::regclass
      and conname='tournament_teams_owner_user_id_fkey'
  ) then
    alter table public.tournament_teams
      add constraint tournament_teams_owner_user_id_fkey
      foreign key(owner_user_id) references public.profiles(id) on delete restrict;
  end if;

  update public.tournament_teams
  set owner_user_id=captain_user_id
  where owner_user_id is null;

  if exists(select 1 from public.tournament_teams where owner_user_id is null) then
    raise exception 'football roster migration: every existing team requires an owner';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.tournament_teams'::regclass
      and conname='tournament_teams_tournament_id_owner_user_id_key'
  ) then
    alter table public.tournament_teams
      add constraint tournament_teams_tournament_id_owner_user_id_key
      unique(tournament_id,owner_user_id);
  end if;

  -- owner_user_id intentionally remains nullable in this slice. Task 3 makes
  -- every live team writer owner-aware before setting the final NOT NULL.
  create table if not exists public.tournament_roster_reservations (
    id uuid primary key default gen_random_uuid(),
    tournament_id uuid not null
      references public.tournaments(id) on delete cascade,
    team_id uuid not null
      references public.tournament_teams(id) on delete cascade,
    invited_guest_id uuid not null
      references public.invited_guests(id) on delete restrict,
    team_role text not null,
    position text,
    selected_by_user_id uuid not null
      references public.profiles(id) on delete restrict,
    link_status text not null default 'pending',
    link_error_code text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint tournament_roster_reservations_tournament_guest_key
      unique(tournament_id,invited_guest_id),
    constraint tournament_roster_reservations_team_role_check
      check(team_role in ('starter','substitute','coach','manager')),
    constraint tournament_roster_reservations_position_check check(
      team_role in ('coach','manager') and position is null
      or
      team_role in ('starter','substitute')
      and position is not null
      and position in ('GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST')
    ),
    constraint tournament_roster_reservations_link_status_check
      check(link_status in ('pending','conflict')),
    constraint tournament_roster_reservations_link_error_check
      check(link_status<>'pending' or link_error_code is null)
  );

  create index if not exists tournament_roster_reservations_team_id_idx
    on public.tournament_roster_reservations(team_id);
  create index if not exists tournament_roster_reservations_invited_guest_id_idx
    on public.tournament_roster_reservations(invited_guest_id);

  if (select count(*) from auth.users)<>v_auth_user_count
     or (select count(*) from public.profiles)<>v_profile_count
     or (select count(*) from public.invited_guests)<>v_invited_athlete_count
     or (select count(*) from public.tournament_teams)<>v_team_count
     or (select count(*) from public.tournament_participants)<>v_participant_count
     or (select count(*) from public.tournament_roster_reservations)<>v_reservation_count then
    raise exception 'football roster migration: protected aggregate changed';
  end if;
end;
$$;

alter table public.tournament_roster_reservations enable row level security;
revoke all on public.tournament_roster_reservations
  from public, anon, authenticated;
grant all on public.tournament_roster_reservations to service_role;

-- All roster mutations must pass through the validated RPC surface. Revoke
-- TRUNCATE as well as row-level writes so authenticated clients cannot bypass
-- those invariants through raw table privileges.
revoke insert,update,delete,truncate on
  public.invited_guests,
  public.tournament_teams,
  public.tournament_participants,
  public.tournament_roster_reservations,
  public.team_invites
from public,anon,authenticated;

-- Retain only the existing safe column-level directory grant. Newly added
-- opaque identity and private contact columns have no authenticated grant.
revoke select on public.invited_guests from public, anon, authenticated;

create or replace function private.set_tournament_roster_reservation_updated_at()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  new.updated_at=now();
  return new;
end;
$$;
revoke all on function private.set_tournament_roster_reservation_updated_at()
  from public, anon, authenticated, service_role;

drop trigger if exists tournament_roster_reservations_set_updated_at
  on public.tournament_roster_reservations;
create trigger tournament_roster_reservations_set_updated_at
before update on public.tournament_roster_reservations
for each row execute function private.set_tournament_roster_reservation_updated_at();

comment on column public.invited_guests.id is
  'Opaque imported athlete identity safe for roster APIs.';
comment on column public.tournament_teams.owner_user_id is
  'Profile that owns the team independently of playing captain membership.';
comment on table public.tournament_roster_reservations is
  'Inactive imported athletes holding Football roster places until activation.';

-- Task 2: immediate complete-roster registration.  The reservation guard is
-- deliberately structural: status-only conflict marking remains possible after
-- the linked profile activates.
create or replace function private.validate_football_roster_reservation_write()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_tournament public.tournaments;
  v_athlete public.invited_guests;
  v_total integer;
  v_players integer;
  v_coaches integer;
  v_managers integer;
begin
  if not exists(
    select 1
    from public.tournament_teams team
    where team.id=new.team_id
      and team.tournament_id=new.tournament_id
  ) then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=new.tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;

  select * into v_athlete
  from public.invited_guests athlete
  where athlete.id=new.invited_guest_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_athlete.gender is distinct from v_tournament.gender_division then
    raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
  end if;

  if new.team_role is null
     or new.team_role not in ('starter','substitute','coach','manager') then
    raise exception 'FAWZ_FOOTBALL_ROSTER_INCOMPLETE' using errcode='23514';
  end if;
  if new.team_role in ('starter','substitute') then
    if nullif(btrim(new.position),'') is null then
      raise exception 'FAWZ_FOOTBALL_POSITION_REQUIRED' using errcode='23514';
    end if;
    if new.position<>all(array['GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST']::text[]) then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
  elsif new.position is not null then
    raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
  end if;

  if (tg_op='INSERT' or (
        new.tournament_id,
        new.team_id,
        new.invited_guest_id,
        new.team_role,
        new.position
      ) is distinct from (
        old.tournament_id,
        old.team_id,
        old.invited_guest_id,
        old.team_role,
        old.position
      )) and exists(
        select 1
        from public.profiles profile
        where lower(trim(profile.email))=lower(trim(v_athlete.email))
          and profile.activated_at is not null
      ) then
    raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
  end if;

  select
    count(*),
    count(*) filter(where roster.team_role in ('starter','substitute')),
    count(*) filter(where roster.team_role='coach'),
    count(*) filter(where roster.team_role='manager')
  into v_total,v_players,v_coaches,v_managers
  from (
    select participant.team_role
    from public.tournament_participants participant
    where participant.team_id=new.team_id
    union all
    select reservation.team_role
    from public.tournament_roster_reservations reservation
    where reservation.team_id=new.team_id
      and reservation.id is distinct from new.id
  ) roster;

  if v_total>=16
     or (new.team_role in ('starter','substitute') and v_players>=14)
     or (new.team_role='coach' and v_coaches>=1)
     or (new.team_role='manager' and v_managers>=1) then
    raise exception 'FAWZ_FOOTBALL_ROSTER_OVER_CAP' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_football_roster_reservation_write()
  from public,anon,authenticated,service_role;

drop trigger if exists validate_football_roster_reservation_write
  on public.tournament_roster_reservations;
create trigger validate_football_roster_reservation_write
before insert or update of
  tournament_id,team_id,invited_guest_id,team_role,position
on public.tournament_roster_reservations
for each row execute function private.validate_football_roster_reservation_write();

-- Team-assignment validation counts active participants and inactive
-- reservations together.  Canonical registrar-assigned Football team positions
-- do not depend on an athlete's optional sport-profile preference; existing
-- saved preferences remain compatible and self-service free agents still need one.
create or replace function private.normalize_football_position(p_position text)
returns text
language sql
immutable
security definer
set search_path=''
as $$
  select case lower(btrim(p_position))
    when 'gk' then 'GK'
    when 'goalkeeper' then 'GK'
    when 'حارس مرمى' then 'GK'
    when 'حارس' then 'GK'
    when 'cb' then 'CB'
    when 'center back' then 'CB'
    when 'centre back' then 'CB'
    when 'defender' then 'CB'
    when 'قلب دفاع' then 'CB'
    when 'مدافع' then 'CB'
    when 'lb' then 'LB'
    when 'left back' then 'LB'
    when 'ظهير أيسر' then 'LB'
    when 'rb' then 'RB'
    when 'right back' then 'RB'
    when 'ظهير أيمن' then 'RB'
    when 'cdm' then 'CDM'
    when 'defensive midfielder' then 'CDM'
    when 'defensive mid' then 'CDM'
    when 'مدافع مرتكز' then 'CDM'
    when 'محور دفاعي' then 'CDM'
    when 'cm' then 'CM'
    when 'center midfielder' then 'CM'
    when 'central midfielder' then 'CM'
    when 'center mid' then 'CM'
    when 'midfielder' then 'CM'
    when 'لاعب وسط' then 'CM'
    when 'وسط' then 'CM'
    when 'cam' then 'CAM'
    when 'attacking midfielder' then 'CAM'
    when 'attacking mid' then 'CAM'
    when 'وسط هجومي' then 'CAM'
    when 'lw' then 'LW'
    when 'left winger' then 'LW'
    when 'جناح أيسر' then 'LW'
    when 'rw' then 'RW'
    when 'right winger' then 'RW'
    when 'جناح أيمن' then 'RW'
    when 'st' then 'ST'
    when 'striker' then 'ST'
    when 'forward' then 'ST'
    when 'مهاجم' then 'ST'
    else null
  end;
$$;
revoke all on function private.normalize_football_position(text)
  from public,anon,authenticated,service_role;

drop function if exists private.assert_membership_assignment(
  uuid,uuid,text,text,uuid
);
create or replace function private.assert_membership_assignment(
  p_tournament_id uuid,
  p_user_id uuid,
  p_role text,
  p_position text,
  p_team_id uuid default null,
  p_exclude_participant_id uuid default null
)
returns void
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_tournament public.tournaments;
  v_rule private.sport_registration_rules;
  v_total integer;
  v_players integer;
  v_role_count integer;
begin
  select * into v_tournament
  from private.assert_tournament_gender_eligibility(p_tournament_id,p_user_id);
  select * into v_rule
  from private.sport_registration_rules rule
  where rule.sport_id=v_tournament.sport_id;

  if p_role is null or p_role not in ('starter','substitute','coach','manager') then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='22023';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs'
     and p_role<>'starter' then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;

  if p_role in ('starter','substitute') and v_rule.requires_position then
    if v_tournament.rules_code='football_balanced_league_playoffs'
       and p_team_id is not null then
      if nullif(btrim(p_position),'') is null
         or p_position is distinct from private.normalize_football_position(p_position) then
        raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
      end if;
    elsif nullif(btrim(p_position),'') is null or not exists(
      select 1
      from public.player_sport_profiles sport_profile
      where sport_profile.user_id=p_user_id
        and sport_profile.sport_id=v_tournament.sport_id
        and p_position in (sport_profile.position,sport_profile.secondary_position)
    ) then
      raise exception 'FAWZ_SPORT_PROFILE_REQUIRED' using errcode='23514';
    end if;
  end if;

  if v_tournament.rules_code='football_balanced_league_playoffs' and exists(
    select 1
    from public.profiles profile
    where profile.id=p_user_id
      and profile.project_start_date is not null
      and profile.project_start_date>current_date-interval '6 months'
  ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;

  if p_team_id is not null then
    if not exists(
      select 1
      from public.tournament_teams team
      where team.id=p_team_id
        and team.tournament_id=p_tournament_id
    ) then
      raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
    end if;

    select
      count(*),
      count(*) filter(where roster.team_role in ('starter','substitute')),
      count(*) filter(where roster.team_role=p_role)
    into v_total,v_players,v_role_count
    from (
      select participant.team_role
      from public.tournament_participants participant
      where participant.team_id=p_team_id
        and participant.id is distinct from p_exclude_participant_id
      union all
      select reservation.team_role
      from public.tournament_roster_reservations reservation
      where reservation.team_id=p_team_id
    ) roster;

    if v_tournament.rules_code='football_balanced_league_playoffs' then
      if v_total>=16
         or (p_role in ('starter','substitute') and v_players>=14)
         or (p_role='coach' and v_role_count>=1)
         or (p_role='manager' and v_role_count>=1) then
        raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
      end if;
    elsif p_role='starter' and v_players>=v_rule.squad_max then
      raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
    end if;
  end if;
end;
$$;
revoke all on function private.assert_membership_assignment(uuid,uuid,text,text,uuid,uuid)
  from public,anon,authenticated,service_role;

create or replace function public.search_football_roster_candidates(
  p_tournament_id uuid,
  p_search text,
  p_after_athlete_id uuid,
  p_page_size integer
)
returns table(
  athlete_id uuid,
  user_id uuid,
  full_name_ar text,
  full_name_en text,
  avatar_url text,
  activated boolean,
  "position" text,
  secondary_position text,
  availability_status text
)
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_actor_email text;
  v_tournament public.tournaments;
  v_limit integer;
  v_search text;
begin
  v_actor:=private.require_active_user();
  select profile.email into v_actor_email
  from public.profiles profile
  where profile.id=v_actor;

  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;

  v_limit:=least(greatest(coalesce(p_page_size,20),1),50);
  v_search:=nullif(lower(btrim(coalesce(p_search,''))), '');

  return query
  select
    athlete.id,
    case when profile.activated_at is not null then profile.id end,
    coalesce(profile.full_name_ar,athlete.full_name_ar),
    coalesce(profile.full_name_en,athlete.full_name_en),
    case when profile.activated_at is not null then profile.avatar_url end,
    profile.activated_at is not null,
    sport_profile.position,
    sport_profile.secondary_position,
    case
      when profile.activated_at is not null and exists(
        select 1
        from public.tournament_participants participant
        where participant.tournament_id=p_tournament_id
          and participant.user_id=profile.id
          and participant.team_id is not null
      ) then 'registered'
      when exists(
        select 1
        from public.tournament_roster_reservations reservation
        where reservation.tournament_id=p_tournament_id
          and reservation.invited_guest_id=athlete.id
      ) then 'reserved'
      else 'available'
    end
  from public.invited_guests athlete
  left join lateral (
    select candidate_profile.*
    from public.profiles candidate_profile
    where lower(trim(candidate_profile.email))=lower(trim(athlete.email))
    order by (candidate_profile.activated_at is not null) desc,candidate_profile.id
    limit 1
  ) profile on true
  left join public.player_sport_profiles sport_profile
    on sport_profile.user_id=profile.id
   and sport_profile.sport_id=v_tournament.sport_id
  where athlete.gender=v_tournament.gender_division
    and lower(trim(athlete.email)) is distinct from lower(trim(v_actor_email))
    and (p_after_athlete_id is null or athlete.id>p_after_athlete_id)
    and (
      v_search is null
      or lower(
        coalesce(profile.full_name_ar,athlete.full_name_ar,'')||' '||
        coalesce(profile.full_name_en,athlete.full_name_en,'')
      ) like '%'||v_search||'%'
    )
  order by athlete.id
  limit v_limit;
end;
$$;

create or replace function public.get_tournament_roster(p_tournament_id uuid)
returns table(
  entry_kind text,
  entry_id uuid,
  athlete_id uuid,
  user_id uuid,
  tournament_id uuid,
  team_id uuid,
  full_name_ar text,
  full_name_en text,
  avatar_url text,
  team_role text,
  "position" text,
  activation_status text,
  rostered_at timestamptz
)
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  perform private.require_active_user();
  if not exists(
    select 1 from public.tournaments tournament where tournament.id=p_tournament_id
  ) then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  return query
  select roster.*
  from (
    select
      'participant'::text as entry_kind,
      participant.id as entry_id,
      athlete.id as athlete_id,
      participant.user_id as user_id,
      participant.tournament_id,
      participant.team_id,
      coalesce(profile.full_name_ar,athlete.full_name_ar) as full_name_ar,
      coalesce(profile.full_name_en,athlete.full_name_en) as full_name_en,
      profile.avatar_url,
      participant.team_role,
      participant.position,
      'active'::text as activation_status,
      participant.registered_at as rostered_at
    from public.tournament_participants participant
    join public.profiles profile on profile.id=participant.user_id
    join public.invited_guests athlete
      on lower(trim(athlete.email))=lower(trim(profile.email))
    where participant.tournament_id=p_tournament_id
      and participant.team_id is not null

    union all

    select
      'reservation'::text,
      reservation.id,
      athlete.id,
      case when profile.activated_at is not null then profile.id end,
      reservation.tournament_id,
      reservation.team_id,
      coalesce(profile.full_name_ar,athlete.full_name_ar),
      coalesce(profile.full_name_en,athlete.full_name_en),
      case when profile.activated_at is not null then profile.avatar_url end,
      reservation.team_role,
      reservation.position,
      reservation.link_status,
      reservation.created_at
    from public.tournament_roster_reservations reservation
    join public.invited_guests athlete on athlete.id=reservation.invited_guest_id
    left join lateral (
      select candidate_profile.*
      from public.profiles candidate_profile
      where lower(trim(candidate_profile.email))=lower(trim(athlete.email))
      order by (candidate_profile.activated_at is not null) desc,candidate_profile.id
      limit 1
    ) profile on true
    where reservation.tournament_id=p_tournament_id
  ) roster
  order by roster.team_id,roster.team_role,roster.rostered_at,roster.entry_id;
end;
$$;

create or replace function public.register_football_team(
  p_tournament_id uuid,
  p_team_name text,
  p_creator_role text,
  p_creator_position text,
  p_selections jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_actor_profile public.profiles;
  v_actor_athlete public.invited_guests;
  v_actor_participant public.tournament_participants;
  v_team public.tournament_teams;
  v_selection jsonb;
  v_athlete public.invited_guests;
  v_profile public.profiles;
  v_existing public.tournament_participants;
  v_athlete_id uuid;
  v_role text;
  v_storage_role text;
  v_position text;
  v_selection_count integer;
  v_athlete_count integer;
  v_players integer;
  v_coaches integer;
  v_managers integer;
  v_goalkeepers integer;
  v_inactive integer;
  v_has_existing boolean;
  v_roster jsonb;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();

  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;

  select * into v_actor_profile
  from public.profiles profile
  where profile.id=v_actor
    and profile.activated_at is not null
  for update;
  if not found then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;
  select * into v_actor_athlete
  from public.invited_guests athlete
  where lower(trim(athlete.email))=lower(trim(v_actor_profile.email));
  if not found then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;
  if v_actor_profile.gender is distinct from v_tournament.gender_division then
    raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
  end if;
  if v_actor_profile.project_start_date is not null
     and v_actor_profile.project_start_date>current_date-interval '6 months' then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;

  if nullif(btrim(p_team_name),'') is null
     or p_creator_role is null
     or p_creator_role not in ('player','coach','manager')
     or jsonb_typeof(p_selections) is distinct from 'array' then
    raise exception 'FAWZ_FOOTBALL_ROSTER_INCOMPLETE' using errcode='23514';
  end if;
  if jsonb_array_length(p_selections)<>15 then
    raise exception 'FAWZ_FOOTBALL_ROSTER_INCOMPLETE' using errcode='23514';
  end if;
  if exists(
    select 1
    from jsonb_array_elements(p_selections) selection(value)
    where jsonb_typeof(selection.value) is distinct from 'object'
  ) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  if exists(
    select 1
    from jsonb_array_elements(p_selections) selection(value)
    where not (selection.value ? 'athlete_id')
       or not (selection.value ? 'role')
       or not (selection.value ? 'position')
       or exists(
         select 1
         from jsonb_object_keys(selection.value) object_key(key)
         where object_key.key not in ('athlete_id','role','position')
       )
  ) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;

  if p_creator_role='player' then
    if nullif(btrim(p_creator_position),'') is null then
      raise exception 'FAWZ_FOOTBALL_POSITION_REQUIRED' using errcode='23514';
    end if;
    if p_creator_position<>all(array['GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST']::text[]) then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
  elsif p_creator_position is not null then
    raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
  end if;

  select count(*) into v_selection_count
  from jsonb_array_elements(p_selections) selection(value)
  where selection.value->>'role' in ('player','coach','manager');
  if v_selection_count<>15 then
    raise exception 'FAWZ_FOOTBALL_ROSTER_INCOMPLETE' using errcode='23514';
  end if;

  if exists(
    select 1
    from jsonb_array_elements(p_selections) selection(value)
    where (selection.value->>'role'='player'
           and nullif(btrim(selection.value->>'position'),'') is null)
  ) then
    raise exception 'FAWZ_FOOTBALL_POSITION_REQUIRED' using errcode='23514';
  end if;
  if exists(
    select 1
    from jsonb_array_elements(p_selections) selection(value)
    where (selection.value->>'role'='player'
           and selection.value->>'position'<>all(
             array['GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST']::text[]
           ))
       or (selection.value->>'role' in ('coach','manager')
           and selection.value->'position'<>'null'::jsonb)
  ) then
    raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
  end if;

  select count(distinct (selection.value->>'athlete_id')::uuid)
  into v_athlete_count
  from jsonb_array_elements(p_selections) selection(value);
  if v_athlete_count<>15 or exists(
    select 1
    from jsonb_array_elements(p_selections) selection(value)
    where (selection.value->>'athlete_id')::uuid=v_actor_athlete.id
  ) then
    raise exception 'FAWZ_DUPLICATE_ATHLETE' using errcode='23505';
  end if;

  select
    count(*) filter(where selection.value->>'role'='player')
      +case when p_creator_role='player' then 1 else 0 end,
    count(*) filter(where selection.value->>'role'='coach')
      +case when p_creator_role='coach' then 1 else 0 end,
    count(*) filter(where selection.value->>'role'='manager')
      +case when p_creator_role='manager' then 1 else 0 end,
    count(*) filter(
      where selection.value->>'role'='player'
        and selection.value->>'position'='GK'
    )+case when p_creator_role='player' and p_creator_position='GK' then 1 else 0 end
  into v_players,v_coaches,v_managers,v_goalkeepers
  from jsonb_array_elements(p_selections) selection(value);

  if v_players<>14 or v_coaches<>1 or v_managers<>1 then
    raise exception 'FAWZ_FOOTBALL_ROSTER_INCOMPLETE' using errcode='23514';
  end if;
  if v_goalkeepers<1 then
    raise exception 'FAWZ_FOOTBALL_GOALKEEPER_REQUIRED' using errcode='23514';
  end if;

  -- The imported athlete row is the activation/registration synchronization
  -- point. Lock creator and selections together before the tournament so every
  -- registration, including cross-tournament overlap, uses one global order.
  perform athlete.id
  from public.invited_guests athlete
  where athlete.id=v_actor_athlete.id
     or athlete.id in (
       select (selection.value->>'athlete_id')::uuid
       from jsonb_array_elements(p_selections) selection(value)
     )
  order by athlete.id
  for update of athlete;
  get diagnostics v_athlete_count=row_count;
  if v_athlete_count<>16 then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  -- Refresh all mutable registration state after acquiring the shared athlete
  -- locks. Activation uses the same athlete-first protocol before reservations.
  select * into v_actor_athlete
  from public.invited_guests athlete
  where athlete.id=v_actor_athlete.id;
  if not found then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;
  if lower(trim(v_actor_athlete.email)) is distinct from
     lower(trim(v_actor_profile.email)) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;

  perform private.lock_tournament(p_tournament_id);
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  if v_actor_profile.gender is distinct from v_tournament.gender_division
     or v_actor_athlete.gender is distinct from v_tournament.gender_division then
    raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
  end if;

  perform participant.id
  from public.tournament_participants participant
  join public.profiles profile on profile.id=participant.user_id
  join public.invited_guests athlete
    on lower(trim(athlete.email))=lower(trim(profile.email))
  where participant.tournament_id=p_tournament_id
    and (
      athlete.id=v_actor_athlete.id
      or athlete.id in (
        select (selection.value->>'athlete_id')::uuid
        from jsonb_array_elements(p_selections) selection(value)
      )
    )
  order by participant.id
  for update of participant;

  perform reservation.id
  from public.tournament_roster_reservations reservation
  where reservation.tournament_id=p_tournament_id
    and (
      reservation.invited_guest_id=v_actor_athlete.id
      or reservation.invited_guest_id in (
        select (selection.value->>'athlete_id')::uuid
        from jsonb_array_elements(p_selections) selection(value)
      )
    )
  order by reservation.invited_guest_id,reservation.id
  for update of reservation;

  select * into v_actor_participant
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
    and participant.user_id=v_actor
  for update;
  if found and (v_actor_participant.team_id is not null or not v_actor_participant.is_free_agent) then
    raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
  end if;
  if exists(
    select 1
    from public.tournament_roster_reservations reservation
    where reservation.tournament_id=p_tournament_id
      and reservation.invited_guest_id=v_actor_athlete.id
  ) then
    raise exception 'FAWZ_ATHLETE_ALREADY_RESERVED' using errcode='23505';
  end if;

  for v_selection in
    select selection.value
    from jsonb_array_elements(p_selections) selection(value)
    order by (selection.value->>'athlete_id')::uuid
  loop
    v_athlete_id:=(v_selection->>'athlete_id')::uuid;
    select * into v_athlete
    from public.invited_guests athlete
    where athlete.id=v_athlete_id;
    if v_athlete.gender is distinct from v_tournament.gender_division then
      raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
    end if;

    v_profile:=null;
    select * into v_profile
    from public.profiles profile
    where lower(trim(profile.email))=lower(trim(v_athlete.email))
    order by (profile.activated_at is not null) desc,profile.id
    limit 1;

    if v_profile.activated_at is not null then
      if v_profile.gender is distinct from v_tournament.gender_division then
        raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
      end if;
      if v_profile.project_start_date is not null
         and v_profile.project_start_date>current_date-interval '6 months' then
        raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
      end if;
      select * into v_existing
      from public.tournament_participants participant
      where participant.tournament_id=p_tournament_id
        and participant.user_id=v_profile.id
      for update;
      if found and (v_existing.team_id is not null or not v_existing.is_free_agent) then
        raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
      end if;
    end if;

    if exists(
      select 1
      from public.tournament_roster_reservations reservation
      where reservation.tournament_id=p_tournament_id
        and reservation.invited_guest_id=v_athlete_id
    ) then
      raise exception 'FAWZ_ATHLETE_ALREADY_RESERVED' using errcode='23505';
    end if;
  end loop;

  if v_tournament.max_teams is not null and (
    select count(*)
    from public.tournament_teams team
    where team.tournament_id=p_tournament_id
  )>=v_tournament.max_teams then
    raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514';
  end if;

  insert into public.tournament_teams(
    tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
  ) values(
    p_tournament_id,
    btrim(p_team_name),
    case when p_creator_role='player' then v_actor end,
    v_actor,
    'team',
    false,
    0
  ) returning * into v_team;

  v_storage_role:=case when p_creator_role='player' then 'starter' else p_creator_role end;
  v_position:=case when p_creator_role='player' then p_creator_position end;
  perform private.assert_membership_assignment(
    p_tournament_id,v_actor,v_storage_role,v_position,v_team.id,null
  );
  if v_actor_participant.id is null then
    insert into public.tournament_participants(
      tournament_id,user_id,team_id,is_free_agent,team_role,position
    ) values(
      p_tournament_id,v_actor,v_team.id,false,v_storage_role,v_position
    );
  else
    update public.tournament_participants
    set team_id=v_team.id,is_free_agent=false,team_role=v_storage_role,position=v_position
    where id=v_actor_participant.id
      and team_id is null
      and is_free_agent;
    if not found then
      raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
    end if;
  end if;

  for v_selection in
    select selection.value
    from jsonb_array_elements(p_selections) selection(value)
    order by (selection.value->>'athlete_id')::uuid
  loop
    v_athlete_id:=(v_selection->>'athlete_id')::uuid;
    v_role:=v_selection->>'role';
    v_storage_role:=case when v_role='player' then 'substitute' else v_role end;
    v_position:=case when v_role='player' then v_selection->>'position' end;
    select * into v_athlete
    from public.invited_guests athlete
    where athlete.id=v_athlete_id;
    v_profile:=null;
    select * into v_profile
    from public.profiles profile
    where lower(trim(profile.email))=lower(trim(v_athlete.email))
    order by (profile.activated_at is not null) desc,profile.id
    limit 1;

    if v_profile.activated_at is not null then
      perform private.assert_membership_assignment(
        p_tournament_id,v_profile.id,v_storage_role,v_position,v_team.id,null
      );
      select * into v_existing
      from public.tournament_participants participant
      where participant.tournament_id=p_tournament_id
        and participant.user_id=v_profile.id
      for update;
      v_has_existing:=found;
      if v_has_existing then
        update public.tournament_participants
        set team_id=v_team.id,is_free_agent=false,team_role=v_storage_role,position=v_position
        where id=v_existing.id
          and team_id is null
          and is_free_agent;
        if not found then
          raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
        end if;
      else
        insert into public.tournament_participants(
          tournament_id,user_id,team_id,is_free_agent,team_role,position
        ) values(
          p_tournament_id,v_profile.id,v_team.id,false,v_storage_role,v_position
        );
      end if;
    else
      insert into public.tournament_roster_reservations(
        tournament_id,team_id,invited_guest_id,team_role,position,selected_by_user_id
      ) values(
        p_tournament_id,v_team.id,v_athlete_id,v_storage_role,v_position,v_actor
      );
    end if;
  end loop;

  select count(*)::integer into v_inactive
  from public.tournament_roster_reservations reservation
  where reservation.team_id=v_team.id;

  select coalesce(
    jsonb_agg(to_jsonb(roster) order by roster.rostered_at,roster.entry_id),
    '[]'::jsonb
  ) into v_roster
  from public.get_tournament_roster(p_tournament_id) roster
  where roster.team_id=v_team.id;

  return jsonb_build_object(
    'team',jsonb_build_object(
      'id',v_team.id,
      'owner_user_id',v_team.owner_user_id,
      'version',v_team.version
    ),
    'roster',v_roster,
    'counts',jsonb_build_object(
      'players',14,
      'coaches',1,
      'managers',1,
      'total',16,
      'inactive',v_inactive
    )
  );
exception
  when invalid_text_representation then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

create or replace function private.claim_roster_reservations(
  p_user_id uuid,
  p_email text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_athlete public.invited_guests;
  v_profile public.profiles;
  v_pending record;
  v_reservation public.tournament_roster_reservations;
  v_tournament public.tournaments;
  v_team public.tournament_teams;
  v_total integer;
  v_players integer;
  v_coaches integer;
  v_managers integer;
begin
  if p_user_id is null or nullif(lower(trim(p_email)),'') is null then
    return;
  end if;
  select * into v_profile
  from public.profiles profile
  where profile.id=p_user_id
    and profile.activated_at is not null
    and lower(trim(profile.email))=lower(trim(p_email));
  if not found or not exists(
    select 1
    from auth.users auth_user
    where auth_user.id=p_user_id
      and lower(trim(auth_user.email))=lower(trim(p_email))
  ) then
    return;
  end if;

  select * into v_athlete
  from public.invited_guests athlete
  where lower(trim(athlete.email))=lower(trim(p_email))
  for update;
  if not found then
    return;
  end if;

  for v_pending in
    select reservation.id,reservation.tournament_id,reservation.team_id
    from public.tournament_roster_reservations reservation
    where reservation.invited_guest_id=v_athlete.id
      and reservation.link_status='pending'
    order by reservation.tournament_id,reservation.team_id,reservation.id
  loop
    v_reservation:=null;
    begin
      perform private.lock_tournament(v_pending.tournament_id);
      select * into v_reservation
      from public.tournament_roster_reservations reservation
      where reservation.id=v_pending.id
        and reservation.link_status='pending'
      for update;
      if not found then
        continue;
      end if;
      v_tournament:=null;
      select * into v_tournament
      from public.tournaments tournament
      where tournament.id=v_reservation.tournament_id
      for update;
      if not found then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23514';
      end if;
      v_team:=null;
      select * into v_team
      from public.tournament_teams team
      where team.id=v_reservation.team_id
        and team.tournament_id=v_reservation.tournament_id
      for update;
      if not found then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23514';
      end if;

      if v_team.owner_user_id is null
         or v_tournament.rules_code is distinct from 'football_balanced_league_playoffs'
         or v_athlete.gender is distinct from v_tournament.gender_division
         or v_profile.gender is distinct from v_tournament.gender_division then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23514';
      end if;
      if v_profile.project_start_date is not null
         and v_profile.project_start_date>current_date-interval '6 months' then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='42501';
      end if;
      if exists(
        select 1
        from public.tournament_participants participant
        where participant.tournament_id=v_reservation.tournament_id
          and participant.user_id=p_user_id
      ) then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23505';
      end if;
      if v_reservation.team_role in ('starter','substitute') and (
        v_reservation.position is null
        or v_reservation.position<>all(
          array['GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST']::text[]
        )
      ) then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23514';
      end if;
      if v_reservation.team_role in ('coach','manager')
         and v_reservation.position is not null then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23514';
      end if;

      select
        count(*),
        count(*) filter(where roster.team_role in ('starter','substitute')),
        count(*) filter(where roster.team_role='coach'),
        count(*) filter(where roster.team_role='manager')
      into v_total,v_players,v_coaches,v_managers
      from (
        select participant.team_role
        from public.tournament_participants participant
        where participant.team_id=v_reservation.team_id
        union all
        select reservation.team_role
        from public.tournament_roster_reservations reservation
        where reservation.team_id=v_reservation.team_id
          and reservation.id<>v_reservation.id
      ) roster;
      if v_total>=16
         or (v_reservation.team_role in ('starter','substitute') and v_players>=14)
         or (v_reservation.team_role='coach' and v_coaches>=1)
         or (v_reservation.team_role='manager' and v_managers>=1) then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='23514';
      end if;

      insert into public.tournament_participants(
        tournament_id,user_id,team_id,is_free_agent,team_role,position
      ) values(
        v_reservation.tournament_id,
        p_user_id,
        v_reservation.team_id,
        false,
        v_reservation.team_role,
        v_reservation.position
      );
      delete from public.tournament_roster_reservations
      where id=v_reservation.id
        and link_status='pending';
      if not found then
        raise exception 'FAWZ_ACTIVATION_LINK_CONFLICT' using errcode='40001';
      end if;
      update public.tournament_teams
      set version=version+1
      where id=v_reservation.team_id;
    exception when others then
      perform private.lock_tournament(v_pending.tournament_id);
      update public.tournament_roster_reservations
      set
        link_status='conflict',
        link_error_code='FAWZ_ACTIVATION_LINK_CONFLICT'
      where id=v_pending.id
        and link_status='pending';
      if found then
        perform 1
        from public.tournament_teams team
        where team.id=v_pending.team_id
          and team.tournament_id=v_pending.tournament_id
        for update;
        if found then
          update public.tournament_teams
          set version=version+1
          where id=v_pending.team_id
            and tournament_id=v_pending.tournament_id;
        end if;
      end if;
    end;
  end loop;
end;
$$;
revoke all on function private.claim_roster_reservations(uuid,text)
  from public,anon,authenticated,service_role;

create or replace function private.claim_roster_reservations_after_activation()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_email text;
begin
  select lower(trim(auth_user.email)) into v_email
  from auth.users auth_user
  where auth_user.id=new.id;
  perform private.claim_roster_reservations(new.id,v_email);
  return new;
end;
$$;
revoke all on function private.claim_roster_reservations_after_activation()
  from public,anon,authenticated,service_role;

drop trigger if exists claim_football_roster_reservations_after_activation
  on public.profiles;
create trigger claim_football_roster_reservations_after_activation
after update of activated_at on public.profiles
for each row
when (old.activated_at is null and new.activated_at is not null)
execute function private.claim_roster_reservations_after_activation();

-- Cached clients may still hold the generic team command.  Preserve its
-- non-Football contract but route Football exclusively through the atomic
-- complete-roster command before any structural write occurs.
create or replace function public.create_team(
  p_tournament_id uuid,
  p_team jsonb
)
returns public.tournament_teams
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_team public.tournament_teams;
  v_unknown boolean;
  v_role text;
  v_position text;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    raise exception 'FAWZ_COMPLETE_ROSTER_REQUIRED' using errcode='55000';
  end if;

  select * into v_tournament
  from private.assert_player_mutation(p_tournament_id,'team');
  if jsonb_typeof(p_team)<>'object' then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  select exists(
    select 1
    from jsonb_object_keys(p_team) object_key(key)
    where object_key.key not in ('name','crest_url','club_code','role','position')
  ) into v_unknown;
  if v_unknown or nullif(btrim(p_team->>'name'),'') is null then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;

  select * into v_participant
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
    and participant.user_id=v_actor
  for update;
  if found and v_participant.team_id is not null then
    raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505';
  end if;
  if v_tournament.max_teams is not null and (
    select count(*)
    from public.tournament_teams team
    where team.tournament_id=p_tournament_id
  )>=v_tournament.max_teams then
    raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514';
  end if;

  v_role:=coalesce(nullif(p_team->>'role',''),'starter');
  v_position:=nullif(btrim(p_team->>'position'),'');
  if v_role<>'starter' then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  perform private.assert_membership_assignment(
    p_tournament_id,v_actor,v_role,v_position,null
  );
  insert into public.tournament_teams(
    tournament_id,name,crest_url,club_code,captain_user_id,
    owner_user_id,entry_kind,is_locked,version
  ) values(
    p_tournament_id,
    btrim(p_team->>'name'),
    nullif(btrim(p_team->>'crest_url'),''),
    nullif(btrim(p_team->>'club_code'),''),
    v_actor,v_actor,'team',false,1
  ) returning * into v_team;
  if v_participant.id is null then
    insert into public.tournament_participants(
      tournament_id,user_id,team_id,is_free_agent,team_role,position
    ) values(
      p_tournament_id,v_actor,v_team.id,false,v_role,v_position
    );
  else
    update public.tournament_participants
    set team_id=v_team.id,is_free_agent=false,team_role=v_role,position=v_position
    where id=v_participant.id;
  end if;
  return v_team;
end;
$$;

create or replace function public.get_team_candidates(
  p_team_id uuid,
  p_search text,
  p_after_user_id uuid,
  p_page_size integer
)
returns table(
  user_id uuid,
  full_name_ar text,
  full_name_en text,
  avatar_url text,
  "position" text,
  secondary_position text,
  is_registered boolean,
  pending_invite boolean
)
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_limit integer;
  v_search text;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_team.tournament_id;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    raise exception 'FAWZ_COMPLETE_ROSTER_REQUIRED' using errcode='55000';
  end if;
  if v_team.captain_user_id<>v_actor
     and not public.has_role(v_actor,'admin'::public.app_role) then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  if v_tournament.registration_policy='individual' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='42501';
  end if;

  v_limit:=least(greatest(coalesce(p_page_size,20),1),50);
  v_search:=nullif(lower(btrim(coalesce(p_search,''))), '');
  return query
  select
    profile.id,
    profile.full_name_ar,
    profile.full_name_en,
    profile.avatar_url,
    sport_profile.position,
    sport_profile.secondary_position,
    participant.id is not null,
    exists(
      select 1
      from public.team_invites invite
      where invite.team_id=p_team_id
        and invite.player_id=profile.id
        and invite.status='pending'
    )
  from public.profiles profile
  left join public.tournament_participants participant
    on participant.tournament_id=v_team.tournament_id
   and participant.user_id=profile.id
  left join public.player_sport_profiles sport_profile
    on sport_profile.user_id=profile.id
   and sport_profile.sport_id=v_tournament.sport_id
  where profile.activated_at is not null
    and profile.gender=v_tournament.gender_division
    and profile.id<>v_actor
    and (participant.id is null or participant.team_id is null)
    and (p_after_user_id is null or profile.id>p_after_user_id)
    and (
      v_search is null
      or lower(
        coalesce(profile.full_name_ar,'')||' '||coalesce(profile.full_name_en,'')
      ) like '%'||v_search||'%'
    )
    and (
      not exists(
        select 1
        from public.team_invites other_invite
        where other_invite.tournament_id=v_team.tournament_id
          and other_invite.player_id=profile.id
          and other_invite.status='pending'
      )
      or exists(
        select 1
        from public.team_invites own_invite
        where own_invite.team_id=p_team_id
          and own_invite.player_id=profile.id
          and own_invite.status='pending'
      )
    )
  order by profile.id
  limit v_limit;
end;
$$;

create or replace function public.send_team_invite(
  p_team_id uuid,
  p_expected_team_version bigint,
  p_invitee_user_id uuid,
  p_requested_role text,
  p_requested_position text,
  p_message text
)
returns public.team_invites
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_invite public.team_invites;
begin
  v_actor:=private.require_active_user();
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_team.tournament_id;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    raise exception 'FAWZ_COMPLETE_ROSTER_REQUIRED' using errcode='55000';
  end if;
  select * into v_tournament
  from private.assert_player_mutation(v_team.tournament_id,'invite');
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
  for update;
  if v_team.captain_user_id<>v_actor then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version<>p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if p_invitee_user_id=v_actor then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  perform private.assert_tournament_gender_eligibility(
    v_team.tournament_id,p_invitee_user_id
  );
  select * into v_participant
  from public.tournament_participants participant
  where participant.tournament_id=v_team.tournament_id
    and participant.user_id=p_invitee_user_id
  for update;
  if found and v_participant.team_id is not null then
    raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505';
  end if;
  perform private.assert_membership_assignment(
    v_team.tournament_id,
    p_invitee_user_id,
    p_requested_role,
    nullif(btrim(p_requested_position),''),
    v_team.id
  );
  insert into public.team_invites(
    tournament_id,team_id,player_id,invited_by,requested_role,
    requested_position,message,status
  ) values(
    v_team.tournament_id,
    v_team.id,
    p_invitee_user_id,
    v_actor,
    p_requested_role,
    nullif(btrim(p_requested_position),''),
    nullif(btrim(p_message),''),
    'pending'
  ) returning * into v_invite;
  return v_invite;
exception
  when unique_violation then
    raise exception 'FAWZ_CONFLICT' using errcode='23505';
end;
$$;

create or replace function public.captain_update_team_member(
  p_team_id uuid,
  p_participant_id uuid,
  p_expected_team_version bigint,
  p_role text,
  p_position text
)
returns public.tournament_participants
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
begin
  v_actor:=private.require_active_user();
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  perform private.lock_tournament(v_team.tournament_id);
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_team.tournament_id
  for update;
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
  for update;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    raise exception 'FAWZ_COMPLETE_ROSTER_REQUIRED' using errcode='55000';
  end if;
  if v_team.captain_user_id<>v_actor then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version<>p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  select * into v_participant
  from public.tournament_participants participant
  where participant.id=p_participant_id
    and participant.tournament_id=v_team.tournament_id
    and participant.team_id=p_team_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_participant.user_id=v_team.captain_user_id
     and (p_role is null or p_role not in ('starter','substitute')) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  perform private.assert_membership_assignment(
    v_team.tournament_id,
    v_participant.user_id,
    p_role,
    nullif(btrim(p_position),''),
    p_team_id,
    v_participant.id
  );
  update public.tournament_participants
  set team_role=p_role,position=nullif(btrim(p_position),'')
  where id=v_participant.id
  returning * into v_participant;
  update public.tournament_teams
  set version=version+1
  where id=p_team_id;
  return v_participant;
end;
$$;

create or replace function public.captain_remove_team_member(
  p_team_id uuid,
  p_participant_id uuid,
  p_expected_team_version bigint
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
begin
  v_actor:=private.require_active_user();
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_team.tournament_id;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    raise exception 'FAWZ_COMPLETE_ROSTER_REQUIRED' using errcode='55000';
  end if;
  select * into v_tournament
  from private.assert_player_mutation(v_team.tournament_id,null);
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
  for update;
  if v_team.captain_user_id<>v_actor then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version<>p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  select * into v_participant
  from public.tournament_participants participant
  where participant.id=p_participant_id
    and participant.tournament_id=v_team.tournament_id
    and participant.team_id=p_team_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_participant.user_id=v_actor then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='55000';
  end if;
  if v_tournament.registration_policy='team_only' then
    delete from public.team_invites
    where tournament_id=v_tournament.id
      and player_id=v_participant.user_id
      and status='pending';
    delete from public.tournament_participants
    where id=v_participant.id;
  else
    update public.tournament_participants
    set team_id=null,is_free_agent=true,team_role=null
    where id=v_participant.id;
  end if;
  update public.tournament_teams
  set version=version+1
  where id=p_team_id;
end;
$$;

-- A Football staff creator owns presentation and captain succession even though
-- the team intentionally starts without a playing captain. Task 3 may extend
-- this authority to active managers; this slice permits only owner or admin.
create or replace function public.update_team_presentation(
  p_team_id uuid,
  p_expected_version bigint,
  p_name text,
  p_crest_url text,
  p_club_code text
)
returns public.tournament_teams
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_tournament_id uuid;
  v_is_admin boolean;
begin
  v_actor:=private.require_active_user();
  select team.tournament_id into v_tournament_id
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  perform private.lock_tournament(v_tournament_id);
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
    and team.tournament_id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_CONFLICT' using errcode='40001';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  v_is_admin:=coalesce(
    public.has_role(v_actor,'admin'::public.app_role),false
  );
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    if v_team.owner_user_id is distinct from v_actor and not v_is_admin then
      raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
    end if;
  elsif v_team.captain_user_id is distinct from v_actor then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version is distinct from p_expected_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  if nullif(btrim(p_name),'') is null then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;

  update public.tournament_teams
  set
    name=btrim(p_name),
    crest_url=nullif(btrim(p_crest_url),''),
    club_code=nullif(btrim(p_club_code),''),
    version=version+1
  where id=p_team_id
  returning * into v_team;
  return v_team;
end;
$$;

create or replace function public.transfer_team_captain(
  p_team_id uuid,
  p_new_captain_user_id uuid,
  p_expected_team_version bigint
)
returns public.tournament_teams
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_tournament_id uuid;
  v_is_admin boolean;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  select team.tournament_id into v_tournament_id
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  perform private.lock_tournament(v_tournament_id);
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
    and team.tournament_id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_CONFLICT' using errcode='40001';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  v_is_admin:=coalesce(
    public.has_role(v_actor,'admin'::public.app_role),false
  );
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    if v_team.owner_user_id is distinct from v_actor and not v_is_admin then
      raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
    end if;
  elsif v_team.captain_user_id is distinct from v_actor and not v_is_admin then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version is distinct from p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;

  perform private.assert_tournament_gender_eligibility(
    v_team.tournament_id,p_new_captain_user_id
  );
  if not exists(
    select 1
    from public.tournament_participants participant
    join public.profiles profile on profile.id=participant.user_id
    where participant.tournament_id=v_team.tournament_id
      and participant.team_id=p_team_id
      and participant.user_id=p_new_captain_user_id
      and participant.team_role in ('starter','substitute')
      and profile.activated_at is not null
  ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;

  update public.tournament_teams
  set captain_user_id=p_new_captain_user_id,version=version+1
  where id=p_team_id
  returning * into v_team;
  return v_team;
end;
$$;

drop function if exists public.create_team_with_roster(uuid,text,text,text,jsonb);
drop function if exists public.create_team_with_members(uuid,text,uuid[]);

revoke all on function public.search_football_roster_candidates(uuid,text,uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.search_football_roster_candidates(uuid,text,uuid,integer)
  to authenticated;

revoke all on function public.register_football_team(uuid,text,text,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.register_football_team(uuid,text,text,text,jsonb)
  to authenticated;

revoke all on function public.get_tournament_roster(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_tournament_roster(uuid)
  to authenticated;

comment on function public.search_football_roster_candidates(uuid,text,uuid,integer) is
  'Privacy boundary for Football roster selection: returns opaque athlete IDs and roster-safe fields only.';
comment on function public.register_football_team(uuid,text,text,text,jsonb) is
  'Atomically registers one complete Football team with 14 positioned players, one coach, and one manager without invitations.';
comment on function public.get_tournament_roster(uuid) is
  'Contact-free projection combining active participants with pending or conflicted Football reservations.';
comment on function private.claim_roster_reservations(uuid,text) is
  'Trigger-only activation linker that preserves reserved roles and positions while isolating conflicts.';

-- Task 3: ownership-aware Football roster management. Ownership is durable;
-- active manager membership is a delegated operational permission.
create or replace function private.can_manage_team_roster(
  p_team_id uuid,
  p_actor uuid
)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select p_team_id is not null
    and p_actor is not null
    and exists(
      select 1
      from public.tournament_teams team
      where team.id=p_team_id
        and (
          team.owner_user_id=p_actor
          or exists(
            select 1
            from public.tournament_participants participant
            join public.profiles profile
              on profile.id=participant.user_id
             and profile.activated_at is not null
            where participant.team_id=p_team_id
              and participant.user_id=p_actor
              and participant.team_role='manager'
          )
          or coalesce(public.has_role(p_actor,'admin'::public.app_role),false)
        )
    );
$$;
revoke all on function private.can_manage_team_roster(uuid,uuid)
  from public,anon,authenticated,service_role;

create or replace function private.football_roster_summary(
  p_tournament_id uuid,
  p_team_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
  with roster as (
    select projected.*
    from public.get_tournament_roster(p_tournament_id) projected
    where projected.team_id=p_team_id
  ), counts as (
    select
      count(*) filter(where team_role in ('starter','substitute'))::integer as players,
      count(*) filter(where team_role='coach')::integer as coaches,
      count(*) filter(where team_role='manager')::integer as managers,
      count(*)::integer as total,
      count(*) filter(where entry_kind='reservation')::integer as inactive,
      count(*) filter(
        where team_role in ('starter','substitute') and position='GK'
      )::integer as goalkeepers
    from roster
  )
  select jsonb_build_object(
    'roster',coalesce(
      (select jsonb_agg(to_jsonb(roster) order by roster.rostered_at,roster.entry_id)
       from roster),
      '[]'::jsonb
    ),
    'counts',to_jsonb(counts)
  )
  from counts;
$$;
revoke all on function private.football_roster_summary(uuid,uuid)
  from public,anon,authenticated,service_role;

create or replace function public.fill_football_roster_vacancy(
  p_team_id uuid,
  p_expected_team_version bigint,
  p_athlete_id uuid,
  p_role text,
  p_position text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament_id uuid;
  v_tournament public.tournaments;
  v_team public.tournament_teams;
  v_athlete public.invited_guests;
  v_profile public.profiles;
  v_participant public.tournament_participants;
  v_storage_role text;
  v_position text;
  v_players integer;
  v_coaches integer;
  v_managers integer;
  v_entry_kind text;
  v_entry_id uuid;
  v_summary jsonb;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  if p_team_id is null or p_athlete_id is null
     or p_role is null or p_role not in ('player','coach','manager') then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  if p_role='player' then
    v_position:=nullif(btrim(p_position),'');
    if v_position is null then
      raise exception 'FAWZ_FOOTBALL_POSITION_REQUIRED' using errcode='23514';
    end if;
    if v_position<>all(
      array['GK','CB','LB','RB','CDM','CM','CAM','LW','RW','ST']::text[]
    ) then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
    v_storage_role:='substitute';
  else
    if p_position is not null then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
    v_position:=null;
    v_storage_role:=p_role;
  end if;

  -- Read only enough identity to establish the global athlete-first lock
  -- protocol shared with complete registration and activation linking.
  select team.tournament_id into v_tournament_id
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_athlete
  from public.invited_guests athlete
  where athlete.id=p_athlete_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  perform private.lock_tournament(v_tournament_id);
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
    and team.tournament_id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_CONFLICT' using errcode='40001';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;
  if not private.can_manage_team_roster(p_team_id,v_actor) then
    raise exception 'FAWZ_OWNER_OR_MANAGER_REQUIRED' using errcode='42501';
  end if;
  if v_team.version is distinct from p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked or v_team.is_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  if v_athlete.gender is distinct from v_tournament.gender_division then
    raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
  end if;

  perform participant.id
  from public.tournament_participants participant
  where participant.tournament_id=v_tournament_id
  order by participant.id
  for update of participant;
  perform reservation.id
  from public.tournament_roster_reservations reservation
  where reservation.tournament_id=v_tournament_id
  order by reservation.invited_guest_id,reservation.id
  for update of reservation;

  if exists(
    select 1
    from public.tournament_roster_reservations reservation
    where reservation.tournament_id=v_tournament_id
      and reservation.invited_guest_id=p_athlete_id
  ) then
    raise exception 'FAWZ_ATHLETE_ALREADY_RESERVED' using errcode='23505';
  end if;

  select * into v_profile
  from public.profiles profile
  where lower(trim(profile.email))=lower(trim(v_athlete.email))
  order by (profile.activated_at is not null) desc,profile.id
  limit 1;
  if v_profile.activated_at is not null then
    if v_profile.gender is distinct from v_tournament.gender_division then
      raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
    end if;
    if v_profile.project_start_date is not null
       and v_profile.project_start_date>current_date-interval '6 months' then
      raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
    end if;
    select * into v_participant
    from public.tournament_participants participant
    where participant.tournament_id=v_tournament_id
      and participant.user_id=v_profile.id
    for update;
    if found and (
      v_participant.team_id is not null
      or not v_participant.is_free_agent
      or p_role<>'player'
    ) then
      raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
    end if;
  end if;

  select
    count(*) filter(where roster.team_role in ('starter','substitute')),
    count(*) filter(where roster.team_role='coach'),
    count(*) filter(where roster.team_role='manager')
  into v_players,v_coaches,v_managers
  from (
    select participant.team_role
    from public.tournament_participants participant
    where participant.team_id=p_team_id
    union all
    select reservation.team_role
    from public.tournament_roster_reservations reservation
    where reservation.team_id=p_team_id
  ) roster;
  if (p_role='player' and v_players>=14)
     or (p_role='coach' and v_coaches>=1)
     or (p_role='manager' and v_managers>=1) then
    raise exception 'FAWZ_FOOTBALL_ROSTER_OVER_CAP' using errcode='23514';
  end if;

  if v_profile.activated_at is not null then
    perform private.assert_membership_assignment(
      v_tournament_id,v_profile.id,v_storage_role,v_position,p_team_id,
      v_participant.id
    );
    if v_participant.id is null then
      insert into public.tournament_participants(
        tournament_id,user_id,team_id,is_free_agent,team_role,position
      ) values(
        v_tournament_id,v_profile.id,p_team_id,false,v_storage_role,v_position
      ) returning id into v_entry_id;
    else
      update public.tournament_participants
      set team_id=p_team_id,is_free_agent=false,team_role=v_storage_role,
          position=v_position
      where id=v_participant.id
        and team_id is null
        and is_free_agent
      returning id into v_entry_id;
      if not found then
        raise exception 'FAWZ_ATHLETE_ALREADY_REGISTERED' using errcode='23505';
      end if;
    end if;
    v_entry_kind:='participant';
  else
    insert into public.tournament_roster_reservations(
      tournament_id,team_id,invited_guest_id,team_role,position,
      selected_by_user_id
    ) values(
      v_tournament_id,p_team_id,p_athlete_id,v_storage_role,v_position,v_actor
    ) returning id into v_entry_id;
    v_entry_kind:='reservation';
  end if;

  update public.tournament_teams
  set version=version+1
  where id=p_team_id
  returning * into v_team;
  v_summary:=private.football_roster_summary(v_tournament_id,p_team_id);
  return v_summary||jsonb_build_object(
    'team',jsonb_build_object(
      'id',v_team.id,'owner_user_id',v_team.owner_user_id,
      'captain_user_id',v_team.captain_user_id,'version',v_team.version
    ),
    'entry',jsonb_build_object(
      'entry_kind',v_entry_kind,'entry_id',v_entry_id,
      'athlete_id',p_athlete_id,'team_role',v_storage_role,
      'position',v_position
    )
  );
end;
$$;

create or replace function public.remove_football_roster_member(
  p_team_id uuid,
  p_expected_team_version bigint,
  p_member_kind text,
  p_member_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament_id uuid;
  v_tournament public.tournaments;
  v_team public.tournament_teams;
  v_participant public.tournament_participants;
  v_reservation public.tournament_roster_reservations;
  v_removed_user_id uuid;
  v_removed_role text;
  v_removed_position text;
  v_summary jsonb;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  if p_team_id is null or p_member_id is null
     or p_member_kind is null
     or p_member_kind not in ('participant','reservation') then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  select team.tournament_id into v_tournament_id
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  perform private.lock_tournament(v_tournament_id);
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_tournament_id
  for update;
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id
    and team.tournament_id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_CONFLICT' using errcode='40001';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;
  if not private.can_manage_team_roster(p_team_id,v_actor) then
    raise exception 'FAWZ_OWNER_OR_MANAGER_REQUIRED' using errcode='42501';
  end if;
  if v_team.version is distinct from p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked or v_team.is_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;

  perform participant.id
  from public.tournament_participants participant
  where participant.team_id=p_team_id
  order by participant.id
  for update of participant;
  perform reservation.id
  from public.tournament_roster_reservations reservation
  where reservation.team_id=p_team_id
  order by reservation.id
  for update of reservation;

  if p_member_kind='participant' then
    select * into v_participant
    from public.tournament_participants participant
    where participant.id=p_member_id
      and participant.tournament_id=v_tournament_id
      and participant.team_id=p_team_id
    for update;
    if not found then
      raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
    end if;
    v_removed_user_id:=v_participant.user_id;
    v_removed_role:=v_participant.team_role;
    v_removed_position:=v_participant.position;
    if v_participant.team_role in ('starter','substitute') then
      update public.tournament_participants
      set team_id=null,is_free_agent=true,team_role=null
      where id=v_participant.id;
    elsif v_participant.team_role in ('coach','manager') then
      delete from public.tournament_participants where id=v_participant.id;
    else
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23514';
    end if;
  else
    select * into v_reservation
    from public.tournament_roster_reservations reservation
    where reservation.id=p_member_id
      and reservation.tournament_id=v_tournament_id
      and reservation.team_id=p_team_id
    for update;
    if not found then
      raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
    end if;
    v_removed_role:=v_reservation.team_role;
    v_removed_position:=v_reservation.position;
    delete from public.tournament_roster_reservations
    where id=v_reservation.id;
  end if;

  update public.tournament_teams
  set
    captain_user_id=case
      when captain_user_id=v_removed_user_id then null
      else captain_user_id
    end,
    version=version+1
  where id=p_team_id
  returning * into v_team;
  v_summary:=private.football_roster_summary(v_tournament_id,p_team_id);
  return v_summary||jsonb_build_object(
    'team',jsonb_build_object(
      'id',v_team.id,'owner_user_id',v_team.owner_user_id,
      'captain_user_id',v_team.captain_user_id,'version',v_team.version
    ),
    'removed',jsonb_build_object(
      'member_kind',p_member_kind,'member_id',p_member_id,
      'user_id',v_removed_user_id,'team_role',v_removed_role,
      'position',v_removed_position
    )
  );
end;
$$;

-- Replace every live team writer before finalizing non-null ownership.
create or replace function public.register_for_tournament(
  p_tournament_id uuid,
  p_registration_mode text
)
returns public.tournament_participants
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_team public.tournament_teams;
  v_position text;
  v_team_count integer;
begin
  v_actor:=private.require_active_user();
  select * into v_tournament
  from private.assert_player_mutation(p_tournament_id,p_registration_mode);
  select * into v_participant
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
    and participant.user_id=v_actor
  for update;
  if found then
    return v_participant;
  end if;
  select sport_profile.position into v_position
  from public.player_sport_profiles sport_profile
  where sport_profile.user_id=v_actor
    and sport_profile.sport_id=v_tournament.sport_id
  limit 1;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    v_position:=private.normalize_football_position(v_position);
    if v_position is null then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
  end if;
  if p_registration_mode='individual' then
    select count(*) into v_team_count
    from public.tournament_teams team
    where team.tournament_id=p_tournament_id;
    if v_tournament.max_teams is not null
       and v_team_count>=v_tournament.max_teams then
      raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514';
    end if;
    perform private.assert_membership_assignment(
      p_tournament_id,v_actor,'starter',v_position,null
    );
    insert into public.tournament_teams(
      tournament_id,name,captain_user_id,owner_user_id,
      entry_kind,is_locked,version
    ) values(
      p_tournament_id,
      coalesce(
        (select nullif(coalesce(profile.full_name_en,profile.full_name_ar),'')
         from public.profiles profile where profile.id=v_actor),
        'Individual entry'
      ),
      v_actor,v_actor,'individual',false,1
    ) returning * into v_team;
    insert into public.tournament_participants(
      tournament_id,user_id,team_id,is_free_agent,team_role,position
    ) values(
      p_tournament_id,v_actor,v_team.id,false,'starter',v_position
    ) returning * into v_participant;
  elsif p_registration_mode='free_agent' then
    if v_tournament.max_teams is not null and (
      select count(*)
      from public.tournament_participants participant
      where participant.tournament_id=p_tournament_id
    )>=v_tournament.max_teams*private.team_capacity(p_tournament_id) then
      raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514';
    end if;
    insert into public.tournament_participants(
      tournament_id,user_id,is_free_agent,position
    ) values(
      p_tournament_id,v_actor,true,v_position
    ) returning * into v_participant;
  else
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023';
  end if;
  return v_participant;
end;
$$;

create or replace function public.admin_form_free_agent_teams(
  p_tournament_id uuid,
  p_expected_version bigint,
  p_captain_user_ids uuid[],
  p_random_seed text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_tournament public.tournaments;
  v_eligible integer;
  v_team_count integer;
  v_players_per_team integer:=14;
  v_captain uuid;
  v_team_id uuid;
  v_agent record;
  v_assigned integer:=0;
  v_index integer:=0;
  v_position text;
begin
  perform private.assert_release_writes_available();
  perform private.require_admin();
  if nullif(btrim(p_random_seed),'') is null then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  perform private.lock_tournament(p_tournament_id);
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.version<>p_expected_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.rules_code is distinct from 'football_balanced_league_playoffs'
     or v_tournament.registration_policy<>'team_or_free_agent' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514';
  end if;
  if v_tournament.status<>'upcoming' or v_tournament.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  v_team_count:=coalesce(cardinality(p_captain_user_ids),0);
  if v_team_count=0 or (
    select count(distinct captain_id)
    from unnest(p_captain_user_ids) captain_id
  )<>v_team_count then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  perform participant.id
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
  order by participant.id
  for update of participant;
  v_eligible:=(
    select count(*)
    from public.tournament_participants participant
    where participant.tournament_id=p_tournament_id
      and participant.is_free_agent
      and participant.team_id is null
  );
  if v_eligible<v_players_per_team
     or v_eligible%v_players_per_team<>0
     or v_team_count<>v_eligible/v_players_per_team then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  if v_tournament.max_teams is not null and (
    select count(*) from public.tournament_teams team
    where team.tournament_id=p_tournament_id
  )+v_team_count>v_tournament.max_teams then
    raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514';
  end if;
  if exists(
    select 1
    from unnest(p_captain_user_ids) captain_id
    where not exists(
      select 1
      from public.tournament_participants participant
      where participant.tournament_id=p_tournament_id
        and participant.user_id=captain_id
        and participant.is_free_agent
        and participant.team_id is null
    )
  ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;

  create temporary table if not exists formation_teams(
    ord integer primary key,
    team_id uuid not null,
    captain_id uuid not null
  ) on commit drop;
  truncate formation_teams;
  foreach v_captain in array p_captain_user_ids loop
    v_index:=v_index+1;
    insert into public.tournament_teams(
      tournament_id,name,captain_user_id,owner_user_id,
      entry_kind,is_locked,version
    ) values(
      p_tournament_id,'Team '||v_index,v_captain,v_captain,
      'team',false,1
    ) returning id into v_team_id;
    insert into formation_teams values(v_index,v_team_id,v_captain);
    select private.normalize_football_position(participant.position)
    into v_position
    from public.tournament_participants participant
    where participant.tournament_id=p_tournament_id
      and participant.user_id=v_captain;
    if v_position is null then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
    perform private.assert_membership_assignment(
      p_tournament_id,v_captain,'starter',v_position,v_team_id
    );
    update public.tournament_participants
    set team_id=v_team_id,is_free_agent=false,team_role='starter',
        position=v_position
    where tournament_id=p_tournament_id
      and user_id=v_captain
      and is_free_agent
      and team_id is null;
    if not found then
      raise exception 'FAWZ_CONFLICT' using errcode='40001';
    end if;
    v_assigned:=v_assigned+1;
  end loop;
  for v_agent in
    select participant.*
    from public.tournament_participants participant
    where participant.tournament_id=p_tournament_id
      and participant.is_free_agent
      and participant.team_id is null
    order by encode(
      extensions.digest(p_random_seed||':'||participant.id::text,'sha256'),'hex'
    ),participant.id
  loop
    v_position:=private.normalize_football_position(v_agent.position);
    if v_position is null then
      raise exception 'FAWZ_FOOTBALL_POSITION_INVALID' using errcode='23514';
    end if;
    select formation.team_id into v_team_id
    from formation_teams formation
    order by (
      select count(*)
      from public.tournament_participants member
      where member.team_id=formation.team_id
        and member.team_role in ('starter','substitute')
    ),formation.ord
    limit 1;
    perform private.assert_membership_assignment(
      p_tournament_id,v_agent.user_id,'starter',v_position,v_team_id
    );
    update public.tournament_participants
    set team_id=v_team_id,is_free_agent=false,team_role='starter',
        position=v_position
    where id=v_agent.id and is_free_agent and team_id is null;
    if not found then
      raise exception 'FAWZ_CONFLICT' using errcode='40001';
    end if;
    v_assigned:=v_assigned+1;
  end loop;
  if v_assigned<>v_eligible
     or exists(
       select 1
       from formation_teams formation
       where (
         select count(*)
         from public.tournament_participants participant
         where participant.team_id=formation.team_id
           and participant.team_role in ('starter','substitute')
       )<>v_players_per_team
       or exists(
         select 1
         from public.tournament_participants participant
         where participant.team_id=formation.team_id
           and participant.team_role in ('coach','manager')
       )
     )
     or exists(
       select 1
       from public.tournament_participants participant
       where participant.tournament_id=p_tournament_id
         and participant.is_free_agent
         and participant.team_id is null
     ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  update public.tournaments set version=version+1
  where id=p_tournament_id;
  return jsonb_build_object(
    'teams_created',v_team_count,'players_assigned',v_assigned
  );
end;
$$;

-- Withdrawal is a roster-state mutation, not a new player registration.
-- Complete-roster coaches/managers and selected players may therefore leave
-- even when they do not have a saved Football sport profile.
create or replace function private.assert_player_mutation(
  p_tournament_id uuid,p_mode text default null
)
returns public.tournaments
language plpgsql
security definer
set search_path=''
as $$
declare
  v_t public.tournaments;
  v_actor uuid;
  v_rule private.sport_registration_rules;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  perform private.lock_tournament(p_tournament_id);
  select * into v_t
  from public.tournaments
  where id=p_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  perform private.assert_tournament_gender_eligibility(p_tournament_id,v_actor);
  select * into v_rule
  from private.sport_registration_rules
  where sport_id=v_t.sport_id;
  if not found then
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='23514';
  end if;
  if v_t.status<>'upcoming' or not v_t.registration_open then
    raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000';
  end if;
  if v_t.registration_deadline is not null and now()>v_t.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_t.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  if p_mode is not null
     and p_mode not in ('team','free_agent','individual','invite','withdraw') then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023';
  end if;
  if (p_mode='team' and v_t.registration_policy not in ('team_only','team_or_free_agent'))
     or (p_mode='free_agent' and v_t.registration_policy<>'team_or_free_agent')
     or (p_mode='individual' and v_t.registration_policy<>'individual') then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023';
  end if;
  if p_mode not in ('invite','withdraw')
     and v_rule.requires_sport_profile
     and not exists(
       select 1
       from public.player_sport_profiles sport_profile
       where sport_profile.user_id=v_actor
         and sport_profile.sport_id=v_t.sport_id
         and nullif(btrim(sport_profile.position),'') is not null
     ) then
    raise exception 'FAWZ_SPORT_PROFILE_REQUIRED' using errcode='23514';
  end if;
  if v_t.rules_code='football_balanced_league_playoffs' and exists(
    select 1
    from public.profiles profile
    where profile.id=v_actor
      and profile.project_start_date is not null
      and profile.project_start_date>current_date-interval '6 months'
  ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;
  return v_t;
end;
$$;
revoke all on function private.assert_player_mutation(uuid,text)
  from public,anon,authenticated,service_role;

do $$
begin
  if exists(select 1 from public.tournament_teams where owner_user_id is null) then
    raise exception 'football roster migration: final team owner is required';
  end if;
  alter table public.tournament_teams alter column owner_user_id set not null;
end;
$$;

create or replace function public.leave_tournament_team(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_team public.tournament_teams;
begin
  v_actor:=private.require_active_user();
  select * into v_tournament
  from private.assert_player_mutation(p_tournament_id,'withdraw');
  select * into v_participant
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
    and participant.user_id=v_actor
  for update;
  if not found or v_participant.team_id is null then
    return;
  end if;
  select * into v_team
  from public.tournament_teams team
  where team.id=v_participant.team_id
  for update;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    if v_participant.team_role in ('starter','substitute') then
      update public.tournament_participants
      set team_id=null,is_free_agent=true,team_role=null
      where id=v_participant.id;
    elsif v_participant.team_role in ('coach','manager') then
      delete from public.tournament_participants where id=v_participant.id;
    else
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23514';
    end if;
    update public.tournament_teams
    set
      captain_user_id=case when captain_user_id=v_actor then null else captain_user_id end,
      version=version+1
    where id=v_team.id;
    return;
  end if;
  if v_team.captain_user_id=v_actor then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='55000';
  end if;
  if v_tournament.registration_policy='team_only' then
    delete from public.team_invites
    where tournament_id=p_tournament_id
      and player_id=v_actor
      and status='pending';
    delete from public.tournament_participants where id=v_participant.id;
  else
    update public.tournament_participants
    set team_id=null,is_free_agent=true,team_role=null
    where id=v_participant.id;
  end if;
  update public.tournament_teams set version=version+1 where id=v_team.id;
end;
$$;

create or replace function public.unregister_from_tournament(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_team public.tournament_teams;
begin
  v_actor:=private.require_active_user();
  select * into v_tournament
  from private.assert_player_mutation(p_tournament_id,'withdraw');
  select * into v_participant
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
    and participant.user_id=v_actor
  for update;
  if not found then
    return;
  end if;
  if v_participant.team_id is not null then
    select * into v_team
    from public.tournament_teams team
    where team.id=v_participant.team_id
    for update;
    if v_tournament.rules_code='football_balanced_league_playoffs' then
      if v_participant.team_role in ('starter','substitute') then
        update public.tournament_participants
        set team_id=null,is_free_agent=true,team_role=null
        where id=v_participant.id;
      elsif v_participant.team_role in ('coach','manager') then
        delete from public.tournament_participants where id=v_participant.id;
      else
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23514';
      end if;
      update public.tournament_teams
      set
        captain_user_id=case when captain_user_id=v_actor then null else captain_user_id end,
        version=version+1
      where id=v_team.id;
      return;
    end if;
    if v_team.captain_user_id=v_actor then
      if exists(
        select 1 from public.tournament_participants participant
        where participant.team_id=v_team.id and participant.id<>v_participant.id
      ) or exists(
        select 1 from public.tournament_matches match
        where match.tournament_id=p_tournament_id
          and (match.participant_a_id=v_team.id or match.participant_b_id=v_team.id)
      ) then
        raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='55000';
      end if;
      delete from public.team_invites
      where team_id=v_team.id and status='pending';
      delete from public.tournament_participants where id=v_participant.id;
      delete from public.tournament_teams where id=v_team.id;
      return;
    end if;
  end if;
  delete from public.team_invites
  where tournament_id=p_tournament_id
    and player_id=v_actor
    and status='pending';
  delete from public.tournament_participants where id=v_participant.id;
end;
$$;

create or replace function public.get_registration_state(p_tournament_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_team public.tournament_teams;
  v_managed_team public.tournament_teams;
  v_gender text;
  v_mode text;
  v_blockers text[]:='{}';
  v_actions text[]:='{}';
  v_pending boolean;
  v_pending_role text;
  v_is_captain boolean:=false;
  v_same_division boolean:=false;
  v_release_open boolean:=true;
  v_has_successor boolean:=false;
  v_has_playing_member boolean:=false;
  v_has_sport_profile boolean:=false;
  v_can_manage boolean:=false;
begin
  v_actor:=private.require_active_user();
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select profile.gender into v_gender
  from public.profiles profile where profile.id=v_actor;
  select * into v_participant
  from public.tournament_participants participant
  where participant.tournament_id=p_tournament_id
    and participant.user_id=v_actor;
  if v_participant.team_id is not null then
    select * into v_team
    from public.tournament_teams team
    where team.id=v_participant.team_id;
    v_is_captain:=coalesce(
      v_team.captain_user_id=v_actor
      and v_participant.team_role in ('starter','substitute'),false
    );
    v_has_successor:=exists(
      select 1
      from public.tournament_participants successor
      join public.profiles profile
        on profile.id=successor.user_id
       and profile.activated_at is not null
      where successor.tournament_id=p_tournament_id
        and successor.team_id=v_participant.team_id
        and successor.user_id<>v_actor
        and successor.team_role in ('starter','substitute')
    );
  end if;
  select * into v_managed_team
  from public.tournament_teams team
  where team.tournament_id=p_tournament_id
    and team.owner_user_id=v_actor
  limit 1;
  if not found then
    select team.* into v_managed_team
    from public.tournament_participants manager
    join public.profiles profile
      on profile.id=manager.user_id
     and profile.activated_at is not null
    join public.tournament_teams team on team.id=manager.team_id
    where manager.tournament_id=p_tournament_id
      and manager.user_id=v_actor
      and manager.team_role='manager'
    limit 1;
  end if;
  if v_managed_team.id is not null then
    v_can_manage:=private.can_manage_team_roster(v_managed_team.id,v_actor);
    v_has_playing_member:=exists(
      select 1
      from public.tournament_participants playing
      join public.profiles profile
        on profile.id=playing.user_id
       and profile.activated_at is not null
      where playing.team_id=v_managed_team.id
        and playing.team_role in ('starter','substitute')
    );
  end if;
  v_mode:=case
    when v_participant.id is null then null
    when v_participant.is_free_agent then 'free_agent'
    when v_team.entry_kind='individual' then 'individual'
    else 'team'
  end;
  select invite.requested_role into v_pending_role
  from public.team_invites invite
  where invite.tournament_id=p_tournament_id
    and invite.player_id=v_actor
    and invite.status='pending'
  order by invite.created_at desc
  limit 1;
  v_pending:=found;
  v_has_sport_profile:=exists(
    select 1
    from public.player_sport_profiles sport_profile
    where sport_profile.user_id=v_actor
      and sport_profile.sport_id=v_tournament.sport_id
      and nullif(btrim(sport_profile.position),'') is not null
  );

  if exists(
    select 1 from private.release_maintenance_state
    where singleton and active
  ) then
    v_blockers:=array_append(v_blockers,'RELEASE_MAINTENANCE');
    v_release_open:=false;
  end if;
  if v_tournament.status<>'upcoming' or not v_tournament.registration_open then
    v_blockers:=array_append(v_blockers,'REGISTRATION_CLOSED');
  end if;
  if v_tournament.registration_deadline is not null
     and now()>v_tournament.registration_deadline then
    v_blockers:=array_append(v_blockers,'DEADLINE_PASSED');
  end if;
  if v_tournament.roster_locked then
    v_blockers:=array_append(v_blockers,'ROSTER_LOCKED');
  end if;
  if v_gender is null then
    v_blockers:=array_append(v_blockers,'GENDER_REQUIRED');
  elsif v_gender<>v_tournament.gender_division then
    v_blockers:=array_append(v_blockers,'DIVISION_MISMATCH');
  else
    v_same_division:=true;
  end if;
  if v_tournament.rules_code='football_balanced_league_playoffs' and exists(
    select 1
    from public.profiles profile
    where profile.id=v_actor
      and profile.project_start_date is not null
      and profile.project_start_date>current_date-interval '6 months'
  ) then
    v_blockers:=array_append(v_blockers,'NOT_ELIGIBLE');
  end if;
  if v_same_division and v_tournament.registration_policy='team_or_free_agent' then
    v_actions:=array_append(v_actions,'view_market');
  end if;
  if v_release_open and v_same_division and v_pending then
    v_actions:=array_append(v_actions,'decline_team_invite');
  end if;
  if v_release_open and v_same_division and (
    (v_tournament.rules_code='football_balanced_league_playoffs'
     and v_can_manage and v_has_playing_member)
    or
    (v_tournament.rules_code<>'football_balanced_league_playoffs'
     and v_is_captain and v_has_successor)
  ) and v_tournament.status='upcoming' and not v_tournament.roster_locked then
    v_actions:=array_append(v_actions,'transfer_captain');
  end if;
  if v_release_open and v_same_division
     and v_tournament.rules_code='football_balanced_league_playoffs'
     and v_can_manage
     and v_tournament.status='upcoming'
     and v_tournament.registration_open
     and (
       v_tournament.registration_deadline is null
       or now()<=v_tournament.registration_deadline
     )
     and not v_tournament.roster_locked
     and not v_managed_team.is_locked then
    v_actions:=array_append(v_actions,'manage_roster');
  elsif v_release_open and v_same_division
     and v_tournament.rules_code<>'football_balanced_league_playoffs'
     and v_is_captain
     and v_tournament.status='upcoming'
     and v_tournament.registration_open
     and not v_tournament.roster_locked then
    v_actions:=array_append(v_actions,'manage_roster');
  end if;

  if cardinality(v_blockers)=0 then
    if v_pending then
      v_actions:=array_append(v_actions,'accept_team_invite');
    end if;
    if v_participant.id is null then
      if v_tournament.registration_policy='team_only' then
        v_actions:=array_append(v_actions,'create_team');
      elsif v_tournament.registration_policy='team_or_free_agent' then
        if v_managed_team.id is null then
          v_actions:=array_append(v_actions,'create_team');
        end if;
        if v_tournament.rules_code<>'football_balanced_league_playoffs'
           or v_has_sport_profile then
          v_actions:=array_append(v_actions,'join_free_agent');
        end if;
      else
        v_actions:=array_append(v_actions,'register_individual');
      end if;
    elsif v_mode='free_agent' then
      if v_managed_team.id is null then
        v_actions:=array_append(v_actions,'create_team');
      end if;
      v_actions:=array_append(v_actions,'withdraw');
    elsif v_mode='individual' then
      v_actions:=array_append(v_actions,'withdraw');
    elsif v_tournament.rules_code='football_balanced_league_playoffs' then
      v_actions:=array_append(v_actions,'leave_team');
    elsif not v_is_captain then
      v_actions:=array_append(v_actions,'leave_team');
    elsif not v_has_successor and not exists(
      select 1
      from public.tournament_matches match
      where match.tournament_id=p_tournament_id
        and (
          match.participant_a_id=v_participant.team_id
          or match.participant_b_id=v_participant.team_id
        )
    ) then
      v_actions:=array_append(v_actions,'withdraw');
    end if;
  end if;
  return jsonb_build_object(
    'registered',v_participant.id is not null,
    'participant_id',v_participant.id,
    'mode',v_mode,
    'team_id',v_participant.team_id,
    'managed_team_id',v_managed_team.id,
    'gender_division',v_tournament.gender_division,
    'registration_policy',v_tournament.registration_policy,
    'eligible',cardinality(v_blockers)=0,
    'allowed_actions',to_jsonb(v_actions),
    'blocking_codes',to_jsonb(v_blockers),
    'primary_blocking_code',v_blockers[1]
  );
end;
$$;

create or replace function private.assert_roster_ready(p_team_id uuid)
returns void
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_rule private.sport_registration_rules;
  v_total integer;
  v_players integer;
  v_starters integer;
  v_substitutes integer;
  v_coaches integer;
  v_managers integer;
  v_goalkeepers integer;
begin
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_team.tournament_id;
  select * into v_rule
  from private.sport_registration_rules rule
  where rule.sport_id=v_tournament.sport_id;
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    select
      count(*),
      count(*) filter(where roster.team_role in ('starter','substitute')),
      count(*) filter(where roster.team_role='starter'),
      count(*) filter(where roster.team_role='substitute'),
      count(*) filter(where roster.team_role='coach'),
      count(*) filter(where roster.team_role='manager'),
      count(*) filter(
        where roster.team_role in ('starter','substitute')
          and lower(btrim(coalesce(roster.position,''))) in (
            'gk','goalkeeper','حارس مرمى','حارس'
          )
      )
    into
      v_total,v_players,v_starters,v_substitutes,
      v_coaches,v_managers,v_goalkeepers
    from (
      select participant.team_role,participant.position
      from public.tournament_participants participant
      where participant.team_id=p_team_id
      union all
      select reservation.team_role,reservation.position
      from public.tournament_roster_reservations reservation
      where reservation.team_id=p_team_id
    ) roster;
  else
    select
      count(*),
      count(*) filter(where participant.team_role in ('starter','substitute')),
      count(*) filter(where participant.team_role='starter'),
      count(*) filter(where participant.team_role='substitute'),
      count(*) filter(where participant.team_role='coach'),
      count(*) filter(where participant.team_role='manager'),
      0
    into
      v_total,v_players,v_starters,v_substitutes,
      v_coaches,v_managers,v_goalkeepers
    from public.tournament_participants participant
    where participant.team_id=p_team_id;
  end if;
  if v_tournament.registration_policy='individual' then
    if v_team.entry_kind<>'individual'
       or v_players<>1 or v_starters<>1 or v_substitutes<>0 then
      raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
    end if;
  elsif v_tournament.rules_code='football_balanced_league_playoffs' then
    if v_total<>16 or v_players<>14 or v_coaches<>1
       or v_managers<>1 or v_goalkeepers<1 then
      raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
    end if;
  elsif v_players<>v_rule.team_size
     or v_starters<>v_rule.team_size
     or v_substitutes<>0 then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
end;
$$;
revoke all on function private.assert_roster_ready(uuid)
  from public,anon,authenticated,service_role;

create or replace function public.get_tournament_readiness(p_tournament_id uuid)
returns table(
  code text,
  severity text,
  entity_type text,
  entity_id uuid,
  details jsonb
)
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_tournament public.tournaments;
  v_team record;
  v_total integer;
  v_players integer;
  v_coaches integer;
  v_managers integer;
  v_goalkeepers integer;
  v_inactive integer;
begin
  perform private.require_admin();
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  if v_tournament.registration_open then
    return query select
      'REGISTRATION_STILL_OPEN','blocker','tournament',p_tournament_id,'{}'::jsonb;
  end if;
  if not v_tournament.roster_locked then
    return query select
      'ROSTERS_NOT_LOCKED','blocker','tournament',p_tournament_id,'{}'::jsonb;
  end if;
  if not exists(
    select 1 from public.tournament_teams team
    where team.tournament_id=p_tournament_id
  ) then
    return query select
      'NO_ENTRANTS','blocker','tournament',p_tournament_id,'{}'::jsonb;
  end if;
  for v_team in
    select team.id
    from public.tournament_teams team
    where team.tournament_id=p_tournament_id
  loop
    if v_tournament.rules_code='football_balanced_league_playoffs' then
      select
        count(*),
        count(*) filter(where roster.team_role in ('starter','substitute')),
        count(*) filter(where roster.team_role='coach'),
        count(*) filter(where roster.team_role='manager'),
        count(*) filter(
          where roster.team_role in ('starter','substitute')
            and lower(btrim(coalesce(roster.position,''))) in (
              'gk','goalkeeper','حارس مرمى','حارس'
            )
        ),
        count(*) filter(where roster.entry_kind='reservation')
      into
        v_total,v_players,v_coaches,v_managers,v_goalkeepers,v_inactive
      from (
        select
          participant.team_role,participant.position,'participant'::text as entry_kind
        from public.tournament_participants participant
        where participant.team_id=v_team.id
        union all
        select
          reservation.team_role,reservation.position,'reservation'::text
        from public.tournament_roster_reservations reservation
        where reservation.team_id=v_team.id
      ) roster;
      if v_inactive>0 then
        return query select
          'INACTIVE_ROSTER_MEMBERS','info','team',v_team.id,
          jsonb_build_object('inactive_count',v_inactive);
      end if;
      if v_total<>16 or v_players<>14 or v_coaches<>1
         or v_managers<>1 or v_goalkeepers<1 then
        return query select
          'FOOTBALL_ROSTER_COMPOSITION','blocker','team',v_team.id,
          jsonb_build_object(
            'players',v_players,'players_required',14,
            'coaches',v_coaches,'coaches_required',1,
            'managers',v_managers,'managers_required',1,
            'total',v_total,'total_required',16
          );
        continue;
      end if;
    end if;
    begin
      perform private.assert_roster_ready(v_team.id);
    exception when others then
      return query select
        'INVALID_ROSTER','blocker','team',v_team.id,
        jsonb_build_object('reason',sqlerrm);
    end;
  end loop;
  if v_tournament.rules_code='football_balanced_league_playoffs' and (
    (select count(*) from public.tournament_teams team
     where team.tournament_id=p_tournament_id)<>18
    or exists(
      select 1 from public.tournament_teams team
      where team.tournament_id=p_tournament_id
        and (team.pot is null or not team.is_locked)
    )
  ) then
    return query select
      'FOOTBALL_DRAW_NOT_READY','blocker','tournament',p_tournament_id,'{}'::jsonb;
  end if;
  if not exists(
    select 1 from public.fixture_draws draw
    where draw.tournament_id=p_tournament_id and draw.status='published'
  ) and not (
    v_tournament.fixtures_published_at is not null
    and exists(
      select 1 from public.tournament_matches match
      where match.tournament_id=p_tournament_id
    )
  ) then
    return query select
      'FIXTURES_NOT_PUBLISHED','blocker','tournament',p_tournament_id,'{}'::jsonb;
  end if;
  return query
  select
    'FIXTURE_LOGISTICS_MISSING','blocker','match',match.id,
    jsonb_build_object('status',match.status)
  from public.tournament_matches match
  where match.tournament_id=p_tournament_id
    and match.status in ('draft','scheduled')
    and (match.scheduled_at is null or nullif(btrim(match.venue),'') is null);
  if exists(
    select 1
    from public.tournament_tiebreak_resolutions resolution
    where resolution.tournament_id=p_tournament_id
      and resolution.superseded_at is null
      and cardinality(resolution.ordered_team_ids)<2
  ) then
    return query select
      'TIEBREAK_UNRESOLVED','blocker','tournament',p_tournament_id,'{}'::jsonb;
  end if;
end;
$$;

drop function if exists public.get_free_agent_marketplace(uuid);
create function public.get_free_agent_marketplace(p_tournament_id uuid)
returns table(
  participant_id uuid,
  athlete_id uuid,
  user_id uuid,
  full_name_ar text,
  full_name_en text,
  avatar_url text,
  "position" text,
  secondary_position text,
  skill_level integer,
  years_playing integer,
  preferred_side text,
  availability text[],
  bio text,
  endorsement_count integer,
  pending_invite_status text
)
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
begin
  v_actor:=private.require_active_user();
  select * into v_tournament
  from private.assert_tournament_gender_eligibility(p_tournament_id,v_actor);
  if v_tournament.registration_policy<>'team_or_free_agent' then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='42501';
  end if;
  return query
  select
    participant.id,
    athlete.id,
    participant.user_id,
    profile.full_name_ar,
    profile.full_name_en,
    profile.avatar_url,
    participant.position,
    sport_profile.secondary_position,
    sport_profile.skill_level::integer,
    sport_profile.years_playing::integer,
    sport_profile.preferred_side,
    sport_profile.availability,
    sport_profile.bio,
    (
      select count(*)::integer
      from public.player_endorsements endorsement
      where endorsement.player_id=participant.user_id
        and endorsement.sport_id=v_tournament.sport_id
    ),
    (
      select invite.status
      from public.team_invites invite
      where invite.tournament_id=p_tournament_id
        and invite.player_id=participant.user_id
        and invite.invited_by=v_actor
        and invite.status='pending'
      order by invite.created_at desc
      limit 1
    )
  from public.tournament_participants participant
  join public.profiles profile on profile.id=participant.user_id
  join public.invited_guests athlete
    on lower(trim(athlete.email))=lower(trim(profile.email))
  left join public.player_sport_profiles sport_profile
    on sport_profile.user_id=participant.user_id
   and sport_profile.sport_id=v_tournament.sport_id
  where participant.tournament_id=p_tournament_id
    and participant.is_free_agent
    and participant.team_id is null
    and profile.activated_at is not null
  order by coalesce(profile.full_name_en,profile.full_name_ar),participant.id;
end;
$$;

create or replace function public.update_team_presentation(
  p_team_id uuid,
  p_expected_version bigint,
  p_name text,
  p_crest_url text,
  p_club_code text
)
returns public.tournament_teams
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_tournament_id uuid;
  v_is_admin boolean;
begin
  v_actor:=private.require_active_user();
  select team.tournament_id into v_tournament_id
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  perform private.lock_tournament(v_tournament_id);
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id and team.tournament_id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_CONFLICT' using errcode='40001';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  v_is_admin:=coalesce(public.has_role(v_actor,'admin'::public.app_role),false);
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    if not private.can_manage_team_roster(p_team_id,v_actor) then
      raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
    end if;
  elsif v_team.captain_user_id is distinct from v_actor and not v_is_admin then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version is distinct from p_expected_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  if nullif(btrim(p_name),'') is null then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  update public.tournament_teams
  set
    name=btrim(p_name),
    crest_url=nullif(btrim(p_crest_url),''),
    club_code=nullif(btrim(p_club_code),''),
    version=version+1
  where id=p_team_id
  returning * into v_team;
  return v_team;
end;
$$;

create or replace function public.transfer_team_captain(
  p_team_id uuid,
  p_new_captain_user_id uuid,
  p_expected_team_version bigint
)
returns public.tournament_teams
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_team public.tournament_teams;
  v_tournament public.tournaments;
  v_tournament_id uuid;
  v_is_admin boolean;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  select team.tournament_id into v_tournament_id
  from public.tournament_teams team
  where team.id=p_team_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  perform private.lock_tournament(v_tournament_id);
  select * into v_team
  from public.tournament_teams team
  where team.id=p_team_id and team.tournament_id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_CONFLICT' using errcode='40001';
  end if;
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=v_tournament_id
  for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  v_is_admin:=coalesce(public.has_role(v_actor,'admin'::public.app_role),false);
  if v_tournament.rules_code='football_balanced_league_playoffs' then
    if not private.can_manage_team_roster(p_team_id,v_actor) then
      raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
    end if;
  elsif v_team.captain_user_id is distinct from v_actor and not v_is_admin then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_team.version is distinct from p_expected_team_version then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if v_tournament.status<>'upcoming' or v_tournament.roster_locked then
    raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000';
  end if;
  perform private.assert_tournament_gender_eligibility(
    v_team.tournament_id,p_new_captain_user_id
  );
  if not exists(
    select 1
    from public.tournament_participants participant
    join public.profiles profile
      on profile.id=participant.user_id
     and profile.activated_at is not null
    where participant.tournament_id=v_team.tournament_id
      and participant.team_id=p_team_id
      and participant.user_id=p_new_captain_user_id
      and participant.team_role in ('starter','substitute')
  ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  update public.tournament_teams
  set captain_user_id=p_new_captain_user_id,version=version+1
  where id=p_team_id
  returning * into v_team;
  return v_team;
end;
$$;

revoke all on function public.fill_football_roster_vacancy(uuid,bigint,uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.fill_football_roster_vacancy(uuid,bigint,uuid,text,text)
  to authenticated;
revoke all on function public.remove_football_roster_member(uuid,bigint,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.remove_football_roster_member(uuid,bigint,text,uuid)
  to authenticated;
revoke all on function public.get_free_agent_marketplace(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_free_agent_marketplace(uuid)
  to authenticated;

comment on function public.fill_football_roster_vacancy(uuid,bigint,uuid,text,text) is
  'Immediately fills one combined Football roster vacancy with an active athlete, a free agent, or an inactive reservation.';
comment on function public.remove_football_roster_member(uuid,bigint,text,uuid) is
  'Owner/active-manager/admin removal preserving player free-market position and durable ownership.';
