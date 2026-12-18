begin;
select plan(74);
grant select on public.tournament_teams,
  public.tournament_participants,
  public.tournament_roster_reservations
to authenticated;

select is(
  private.normalize_football_position('goalkeeper'),
  'GK',
  'legacy English goalkeeper preference normalizes to canonical GK'
);
select is(
  private.normalize_football_position('حارس مرمى'),
  'GK',
  'legacy Arabic goalkeeper preference normalizes to canonical GK'
);
select is(
  private.normalize_football_position('midfielder'),
  'CM',
  'legacy midfielder preference normalizes to canonical CM'
);
select is(
  private.normalize_football_position('sweeper'),
  null::text,
  'unknown legacy Football preference is rejected instead of persisted'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.search_football_roster_candidates(uuid,text,uuid,integer)',
    'execute'
  ),
  'authenticated athletes can search the safe Football directory'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.register_football_team(uuid,text,text,text,jsonb)',
    'execute'
  ),
  'authenticated athletes can submit an atomic Football roster'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.get_tournament_roster(uuid)',
    'execute'
  ),
  'authenticated athletes can read the combined tournament roster'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'private.claim_roster_reservations(uuid,text)',
    'execute'
  )
  and not has_function_privilege(
    'service_role',
    'private.claim_roster_reservations(uuid,text)',
    'execute'
  ),
  'reservation linking remains trigger-only'
);

select is(
  (
    select array_agg(argument_name order by ordinal_position)
    from pg_proc procedure
    cross join lateral unnest(procedure.proargnames,procedure.proargmodes)
      with ordinality as argument(argument_name,argument_mode,ordinal_position)
    where procedure.oid=
      'public.search_football_roster_candidates(uuid,text,uuid,integer)'::regprocedure
      and argument.argument_mode='t'
  ),
  array[
    'athlete_id','user_id','full_name_ar','full_name_en','avatar_url',
    'activated','position','secondary_position','availability_status'
  ]::text[],
  'candidate output exposes only opaque identity and roster-safe fields'
);
select is(
  (
    select array_agg(argument_name order by ordinal_position)
    from pg_proc procedure
    cross join lateral unnest(procedure.proargnames,procedure.proargmodes)
      with ordinality as argument(argument_name,argument_mode,ordinal_position)
    where procedure.oid='public.get_tournament_roster(uuid)'::regprocedure
      and argument.argument_mode='t'
  ),
  array[
    'entry_kind','entry_id','athlete_id','user_id','tournament_id','team_id',
    'full_name_ar','full_name_en','avatar_url','team_role','position',
    'activation_status','rostered_at'
  ]::text[],
  'combined roster output exposes no athlete contact or HR fields'
);

select ok(
  (
    select pg_get_functiondef(procedure.oid) ~
      '(?s)from public\.invited_guests athlete.*lower\(trim\(athlete\.email\)\)=lower\(trim\(p_email\)\).*for update;.*for v_pending in'
    from pg_proc procedure
    where procedure.oid='private.claim_roster_reservations(uuid,text)'::regprocedure
  ),
  'activation locks the imported athlete before reading pending reservations'
);
select ok(
  (
    select pg_get_functiondef(procedure.oid) ~
      '(?s)exception when others then\s+perform private\.lock_tournament\(v_pending\.tournament_id\);\s+update public\.tournament_roster_reservations.*link_status=''conflict''.*if found then.*from public\.tournament_teams team.*for update;.*update public\.tournament_teams.*set version=version\+1'
    from pg_proc procedure
    where procedure.oid='private.claim_roster_reservations(uuid,text)'::regprocedure
  ),
  'activation conflicts reacquire the tournament lock before the marker and safe team event'
);
select ok(
  (
    select pg_get_functiondef(procedure.oid) ~
      '(?s)where athlete\.id=v_actor_athlete\.id\s+or athlete\.id in \(.*order by athlete\.id\s+for update of athlete;'
      and pg_get_functiondef(procedure.oid) !~
        '(?s)where lower\(trim\(athlete\.email\)\)=lower\(trim\(v_actor_profile\.email\)\)\s+for update;'
    from pg_proc procedure
    where procedure.oid=
      'public.register_football_team(uuid,text,text,text,jsonb)'::regprocedure
  ),
  'registration locks creator and selections together in one athlete-id order'
);
select ok(
  (
    select
      strpos(definition,'for update of athlete;')>0
      and strpos(definition,'for update of athlete;')<
          strpos(definition,'perform private.lock_tournament(p_tournament_id);')
      and strpos(definition,'perform private.lock_tournament(p_tournament_id);')<
          strpos(definition,'where lower(trim(profile.email))=lower(trim(v_athlete.email))')
    from (
      select pg_get_functiondef(
        'public.register_football_team(uuid,text,text,text,jsonb)'::regprocedure
      ) as definition
    ) function_source
  ),
  'registration classifies selected profiles only after athlete and tournament locks'
);

create temporary table complete_football_athletes(
  seed_ordinal integer primary key,
  email text not null unique,
  athlete_id uuid not null unique,
  user_id uuid unique
);

insert into complete_football_athletes(seed_ordinal,email,athlete_id)
select
  ordinal,
  'complete-football-athlete-'||lpad(ordinal::text,2,'0')||'@example.test',
  tests.create_invited_athlete(
    'complete-football-athlete-'||lpad(ordinal::text,2,'0')||'@example.test',
    'male',
    'Complete Football Athlete '||lpad(ordinal::text,2,'0')
  )
from generate_series(1,17) ordinal;

create temporary table complete_football_ranked as
select
  seed_ordinal as roster_ordinal,
  athlete.*
from complete_football_athletes athlete;

update complete_football_athletes athlete
set user_id=tests.create_user(athlete.email,'male')
from complete_football_ranked ranked
where ranked.athlete_id=athlete.athlete_id
  and ranked.roster_ordinal between 1 and 5;

update public.profiles profile
set
  activated_at=case
    when ranked.roster_ordinal in (1,4,5) then now()
    else null
  end,
  project_start_date=current_date-interval '1 year',
  full_name_en='Complete Football Athlete '||lpad(ranked.roster_ordinal::text,2,'0')
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where profile.id=athlete.user_id;

create temporary table complete_football_creators as
select * from (
  values
    ('manager'::text,'25000000-0000-4000-8000-000000000001'::uuid,
      tests.create_user('complete-football-manager@example.test','male')),
    ('coach'::text,'25000000-0000-4000-8000-000000000002'::uuid,
      tests.create_user('complete-football-coach@example.test','male')),
    ('player'::text,'25000000-0000-4000-8000-000000000003'::uuid,
      tests.create_user('complete-football-player@example.test','male'))
) fixture(creator_role,tournament_id,user_id);

create temporary table complete_football_admin as
select tests.create_user('complete-football-admin@example.test','male') as user_id;

update public.profiles profile
set activated_at=now(),project_start_date=current_date-interval '1 year'
from complete_football_creators creator
where profile.id=creator.user_id;

update public.profiles profile
set activated_at=now(),project_start_date=current_date-interval '1 year'
from complete_football_admin administrator
where profile.id=administrator.user_id;
select tests.grant_role(user_id,'admin') from complete_football_admin;

create temporary table complete_football_female as
select tests.create_invited_athlete(
  'complete-football-female@example.test','female','Complete Football Female'
) as athlete_id;

create temporary table complete_football_creator_athletes as
select creator.creator_role,athlete.id as athlete_id
from complete_football_creators creator
join public.profiles profile on profile.id=creator.user_id
join public.invited_guests athlete
  on lower(trim(athlete.email))=lower(trim(profile.email));

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy,
  registration_open,registration_deadline,roster_locked,version
)
select
  creator.tournament_id,
  (select id from public.sports where key='football'),
  'Complete Football '||initcap(creator.creator_role),
  'team'::public.tournament_format,11,16,16,true,18,
  'upcoming'::public.tournament_status,
  'football_balanced_league_playoffs',
  case creator.creator_role when 'manager' then 2088 when 'coach' then 2089 else 2090 end,
  'male','team_or_free_agent',true,now()+interval '30 days',false,0
from complete_football_creators creator;

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy,
  registration_open,registration_deadline,roster_locked,version
)
values(
  '25000000-0000-4000-8000-000000000004',
  (select id from public.sports where key='padel'),
  'Complete Registration Non-Football Control',
  'team',2,2,2,false,16,'upcoming','padel_groups_knockout',2091,
  'male','team_only',true,now()+interval '30 days',false,0
);

create temporary table complete_football_payloads as
with roles(creator_role) as (
  values ('manager'::text),('coach'::text),('player'::text)
), entries as (
  select
    roles.creator_role,
    ranked.roster_ordinal,
    ranked.athlete_id,
    case
      when roles.creator_role='manager' and ranked.roster_ordinal<=14 then 'player'
      when roles.creator_role='manager' then 'coach'
      when roles.creator_role='coach' and ranked.roster_ordinal<=14 then 'player'
      when roles.creator_role='coach' then 'manager'
      when roles.creator_role='player' and ranked.roster_ordinal<=13 then 'player'
      when roles.creator_role='player' and ranked.roster_ordinal=14 then 'coach'
      else 'manager'
    end as roster_role
  from roles
  cross join complete_football_ranked ranked
  where ranked.roster_ordinal<=15
)
select
  creator_role,
  jsonb_agg(
    jsonb_build_object(
      'athlete_id',athlete_id,
      'role',roster_role,
      'position',case
        when roster_role='player' and roster_ordinal=1 then 'GK'
        when roster_role='player' then 'CB'
        else null
      end
    )
    order by roster_ordinal
  ) as payload
from entries
group by creator_role;

grant select on
  complete_football_athletes,
  complete_football_ranked,
  complete_football_creators,
  complete_football_admin,
  complete_football_creator_athletes,
  complete_football_female,
  complete_football_payloads
to authenticated;

create function pg_temp.replace_complete_payload_entry(
  p_payload jsonb,
  p_ordinal integer,
  p_patch jsonb
) returns jsonb
language sql
immutable
set search_path=''
as $$
  select jsonb_agg(
    case when entry.ordinality=p_ordinal then entry.value||p_patch else entry.value end
    order by entry.ordinality
  )
  from jsonb_array_elements(p_payload) with ordinality entry(value,ordinality)
$$;

create function pg_temp.complete_registration_rejection_code(
  p_tournament_id uuid,
  p_creator_role text,
  p_creator_position text,
  p_payload jsonb
) returns text
language plpgsql
set search_path=''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_message text;
begin
  select jsonb_build_array(
    (select count(*) from public.tournament_teams where tournament_id=p_tournament_id),
    (select count(*) from public.tournament_participants where tournament_id=p_tournament_id),
    (select count(*) from public.tournament_roster_reservations where tournament_id=p_tournament_id)
  ) into v_before;

  begin
    perform public.register_football_team(
      p_tournament_id,
      'Rejected Complete FC',
      p_creator_role,
      p_creator_position,
      p_payload
    );
    v_message:='FAWZ_TEST_NO_ERROR';
  exception when others then
    get stacked diagnostics v_message=message_text;
  end;

  select jsonb_build_array(
    (select count(*) from public.tournament_teams where tournament_id=p_tournament_id),
    (select count(*) from public.tournament_participants where tournament_id=p_tournament_id),
    (select count(*) from public.tournament_roster_reservations where tournament_id=p_tournament_id)
  ) into v_after;

  if v_after is distinct from v_before then
    return 'FAWZ_TEST_NON_ATOMIC:'||v_message;
  end if;
  return v_message;
end;
$$;

-- A selected active athlete starts as an unassigned Football free agent.
insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  '25000000-0000-4000-8000-000000000003',
  athlete.user_id,
  null,
  true,
  null,
  'CB'
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=4;

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';

select is(
  (
    select candidate.availability_status
    from public.search_football_roster_candidates(
      '25000000-0000-4000-8000-000000000003','Athlete 04',null,50
    ) candidate
  ),
  'available',
  'an unassigned Football free agent remains immediately selectable'
);
select is(
  (
    select count(*)::integer
    from public.search_football_roster_candidates(
      '25000000-0000-4000-8000-000000000003','',null,500
    ) candidate
    where candidate.athlete_id=(
      select athlete_id
      from complete_football_creator_athletes
      where creator_role='player'
    )
  ),
  0,
  'candidate search excludes the actor athlete row and clamps oversized pages safely'
);
reset role;

-- A team-assigned active athlete exercises the registered-conflict branch.
insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select
  '25000000-0000-4000-8000-000000000099',
  '25000000-0000-4000-8000-000000000003',
  'Existing Assignment FC',athlete.user_id,athlete.user_id,'team',false,0
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=5;

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  '25000000-0000-4000-8000-000000000003',
  athlete.user_id,
  '25000000-0000-4000-8000-000000000099',
  false,'starter','CB'
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=5;

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    (select payload from complete_football_payloads where creator_role='player')
  ),
  'FAWZ_ATHLETE_ALREADY_REGISTERED',
  'a registered athlete rejects the whole submission atomically'
);
reset role;

delete from public.tournament_participants
where team_id='25000000-0000-4000-8000-000000000099';
delete from public.tournament_teams
where id='25000000-0000-4000-8000-000000000099';

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    pg_temp.replace_complete_payload_entry(
      (select payload from complete_football_payloads where creator_role='player'),
      15,
      jsonb_build_object(
        'athlete_id',
        (select payload->0->>'athlete_id' from complete_football_payloads where creator_role='player')
      )
    )
  ),
  'FAWZ_DUPLICATE_ATHLETE',
  'duplicate athlete selection rejects the whole submission atomically'
);

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    pg_temp.replace_complete_payload_entry(
      (select payload from complete_football_payloads where creator_role='player'),
      1,
      jsonb_build_object('athlete_id',(select athlete_id from complete_football_female))
    )
  ),
  'FAWZ_DIVISION_MISMATCH',
  'a female athlete rejects a men division roster atomically'
);

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    pg_temp.replace_complete_payload_entry(
      (select payload from complete_football_payloads where creator_role='player'),
      2,
      jsonb_build_object('position',null)
    )
  ),
  'FAWZ_FOOTBALL_POSITION_REQUIRED',
  'a missing selected-player position rejects the whole submission atomically'
);

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    pg_temp.replace_complete_payload_entry(
      (select payload from complete_football_payloads where creator_role='player'),
      2,
      jsonb_build_object('position','goalkeeper')
    )
  ),
  'FAWZ_FOOTBALL_POSITION_INVALID',
  'an unknown selected-player position rejects the whole submission atomically'
);

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    (
      select jsonb_agg(
        case
          when entry.value->>'role'='player'
            then entry.value||jsonb_build_object('position','CB')
          else entry.value
        end
        order by entry.ordinality
      )
      from jsonb_array_elements(
        (select payload from complete_football_payloads where creator_role='player')
      ) with ordinality entry(value,ordinality)
    )
  ),
  'FAWZ_FOOTBALL_GOALKEEPER_REQUIRED',
  'a roster without a goalkeeper rejects the whole submission atomically'
);

select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    pg_temp.replace_complete_payload_entry(
      (select payload from complete_football_payloads where creator_role='player'),
      14,
      jsonb_build_object('role','player','position','CB')
    )
  ),
  'FAWZ_FOOTBALL_ROSTER_INCOMPLETE',
  'a wrong role count rejects the whole submission atomically'
);

reset role;
update public.tournaments
set registration_open=false
where id='25000000-0000-4000-8000-000000000003';
select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';
select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    (select payload from complete_football_payloads where creator_role='player')
  ),
  'FAWZ_REGISTRATION_CLOSED',
  'closed registration rejects the whole submission atomically'
);
reset role;
update public.tournaments
set registration_open=true
where id='25000000-0000-4000-8000-000000000003';

update public.tournaments
set roster_locked=true
where id='25000000-0000-4000-8000-000000000003';
select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';
select is(
  pg_temp.complete_registration_rejection_code(
    '25000000-0000-4000-8000-000000000003','player','ST',
    (select payload from complete_football_payloads where creator_role='player')
  ),
  'FAWZ_ROSTER_LOCKED',
  'a roster lock rejects the whole submission atomically'
);
reset role;
update public.tournaments
set roster_locked=false
where id='25000000-0000-4000-8000-000000000003';

-- Register all three creator roles against isolated tournaments.
select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='manager';
select lives_ok(
  format(
    $sql$select public.register_football_team(
      '25000000-0000-4000-8000-000000000001','Manager Creator FC','manager',null,%L::jsonb
    )$sql$,
    (select payload::text from complete_football_payloads where creator_role='manager')
  ),
  'a manager creator registers an immediate complete roster'
);
reset role;

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='coach';
select lives_ok(
  format(
    $sql$select public.register_football_team(
      '25000000-0000-4000-8000-000000000002','Coach Creator FC','coach',null,%L::jsonb
    )$sql$,
    (select payload::text from complete_football_payloads where creator_role='coach')
  ),
  'a coach creator registers an immediate complete roster'
);
reset role;

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';
select lives_ok(
  format(
    $sql$select public.register_football_team(
      '25000000-0000-4000-8000-000000000003','Player Creator FC','player','ST',%L::jsonb
    )$sql$,
    (select payload::text from complete_football_payloads where creator_role='player')
  ),
  'a player creator registers an immediate complete roster'
);
reset role;

select is(
  (
    select count(*)::integer
    from complete_football_creators creator
    join public.tournament_teams team
      on team.tournament_id=creator.tournament_id
     and team.owner_user_id=creator.user_id
  ),
  3,
  'each creator owns exactly one newly registered team'
);
select is(
  (
    select count(*)::integer
    from public.tournament_teams team
    join complete_football_creators creator on creator.tournament_id=team.tournament_id
    where team.version=0
      and team.captain_user_id is not distinct from case
        when creator.creator_role='player' then creator.user_id
        else null
      end
  ),
  3,
  'only the player creator becomes playing captain and every team starts at version zero'
);

select is(
  (
    select participant.team_role
    from public.tournament_participants participant
    join complete_football_creators creator
      on creator.tournament_id=participant.tournament_id
     and creator.user_id=participant.user_id
    where creator.creator_role='manager'
  ),
  'manager',
  'manager creator is materialized as the manager participant'
);
select is(
  (
    select participant.team_role
    from public.tournament_participants participant
    join complete_football_creators creator
      on creator.tournament_id=participant.tournament_id
     and creator.user_id=participant.user_id
    where creator.creator_role='coach'
  ),
  'coach',
  'coach creator is materialized as the coach participant'
);
select is(
  (
    select participant.team_role||':'||participant.position
    from public.tournament_participants participant
    join complete_football_creators creator
      on creator.tournament_id=participant.tournament_id
     and creator.user_id=participant.user_id
    where creator.creator_role='player'
  ),
  'starter:ST',
  'player creator is materialized as a positioned starter'
);

select is(
  (
    select count(*)::integer
    from complete_football_creators creator
    where (
      select count(*)
      from public.get_tournament_roster(creator.tournament_id)
    )=16
  ),
  3,
  'every registered team has exactly sixteen combined roster entries'
);
select is(
  (
    select count(*)::integer
    from complete_football_creators creator
    where (
      select count(*)
      from public.get_tournament_roster(creator.tournament_id) roster
      where roster.team_role in ('starter','substitute')
    )=14
      and (
        select count(*)
        from public.get_tournament_roster(creator.tournament_id) roster
        where roster.team_role='coach'
      )=1
      and (
        select count(*)
        from public.get_tournament_roster(creator.tournament_id) roster
        where roster.team_role='manager'
      )=1
  ),
  3,
  'every combined roster has exactly fourteen players, one coach, and one manager'
);
select is(
  (
    select count(*)::integer
    from complete_football_creators creator
    where exists(
      select 1
      from public.get_tournament_roster(creator.tournament_id) roster
      where roster.team_role in ('starter','substitute') and roster.position='GK'
    )
  ),
  3,
  'every combined roster contains a canonical goalkeeper'
);
select is(
  (
    select count(*)::integer
    from public.team_invites invite
    where invite.tournament_id in (
      select tournament_id from complete_football_creators
    )
  ),
  0,
  'complete Football registration creates no team invitations'
);

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='coach';
select is(
  (
    select candidate.availability_status
    from public.search_football_roster_candidates(
      '25000000-0000-4000-8000-000000000001','',null,50
    ) candidate
    where candidate.athlete_id=(
      select athlete_id from complete_football_ranked where roster_ordinal=1
    )
  ),
  'registered',
  'candidate search marks an assigned activated participant registered'
);
select is(
  (
    select candidate.availability_status
    from public.search_football_roster_candidates(
      '25000000-0000-4000-8000-000000000001','',null,50
    ) candidate
    where candidate.athlete_id=(
      select athlete_id from complete_football_ranked where roster_ordinal=6
    )
  ),
  'reserved',
  'candidate search marks an inactive roster reservation reserved'
);
reset role;

select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    join public.player_sport_profiles sport_profile on sport_profile.user_id=athlete.user_id
    where ranked.roster_ordinal in (1,2,3,4)
      and sport_profile.sport_id=(select id from public.sports where key='football')
  ),
  0,
  'selected activation fixtures intentionally have no Football sport profile'
);
select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    join public.tournament_participants participant on participant.user_id=athlete.user_id
    where ranked.roster_ordinal=1
      and participant.tournament_id in (select tournament_id from complete_football_creators)
      and participant.position='GK'
  ),
  3,
  'active selected players without sport profiles receive the registrar position'
);
select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    join public.tournament_participants participant on participant.user_id=athlete.user_id
    where ranked.roster_ordinal=4
      and participant.tournament_id='25000000-0000-4000-8000-000000000003'
  ),
  1,
  'free-agent reassignment reuses the existing participant row'
);
select is(
  (
    select participant.is_free_agent::text||':'||participant.position
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    join public.tournament_participants participant on participant.user_id=athlete.user_id
    where ranked.roster_ordinal=4
      and participant.tournament_id='25000000-0000-4000-8000-000000000003'
  ),
  'false:CB',
  'free-agent reassignment assigns the team and canonical tournament position'
);

create temporary table complete_activation_expected as
select reservation.tournament_id,reservation.team_role,reservation.position
from complete_football_ranked ranked
join public.tournament_roster_reservations reservation
  on reservation.invited_guest_id=ranked.athlete_id
where ranked.roster_ordinal=2;

select tests.authenticate_as(athlete.user_id)
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=2;
select lives_ok(
  $$select public.mark_password_set()$$,
  'password completion activates and claims every pending reservation without aborting'
);
reset role;
select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join public.tournament_roster_reservations reservation
      on reservation.invited_guest_id=ranked.athlete_id
    where ranked.roster_ordinal=2
  ),
  0,
  'successful activation deletes the pending reservations'
);
select is(
  (
    select count(*)::integer
    from complete_activation_expected expected
    join complete_football_ranked ranked on ranked.roster_ordinal=2
    join complete_football_athletes athlete using(athlete_id)
    join public.tournament_participants participant
      on participant.tournament_id=expected.tournament_id
     and participant.user_id=athlete.user_id
     and participant.team_role=expected.team_role
     and participant.position is not distinct from expected.position
  ),
  3,
  'password-completion linking preserves every reserved role and position'
);
select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    join public.tournament_participants participant on participant.user_id=athlete.user_id
    where ranked.roster_ordinal=2
      and participant.position='CB'
  ),
  3,
  'newly activated players without sport profiles retain the registrar position'
);

-- Create an impossible competing participant to prove that one claim conflict
-- is isolated and does not abort profile activation or other tournament claims.
create temporary table complete_conflict_team_version_before as
select team.id as team_id,team.version
from public.tournament_teams team
where team.tournament_id='25000000-0000-4000-8000-000000000001';

alter table public.tournament_participants disable trigger user;
insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  '25000000-0000-4000-8000-000000000001',
  athlete.user_id,null,true,null,'CB'
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=3;
alter table public.tournament_participants enable trigger user;

select lives_ok(
  $$update public.profiles
    set activated_at=now()
    where id=(
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=3
    )$$,
  'a conflicting reservation never aborts direct profile activation'
);
select is(
  (
    select reservation.link_status||':'||reservation.link_error_code
    from complete_football_ranked ranked
    join public.tournament_roster_reservations reservation
      on reservation.invited_guest_id=ranked.athlete_id
    where ranked.roster_ordinal=3
      and reservation.tournament_id='25000000-0000-4000-8000-000000000001'
  ),
  'conflict:FAWZ_ACTIVATION_LINK_CONFLICT',
  'a competing participant leaves a stable conflict marker on the reservation'
);
select is(
  (
    select team.version-before_version.version
    from public.tournament_teams team
    join complete_conflict_team_version_before before_version
      on before_version.team_id=team.id
  ),
  1::bigint,
  'one activation conflict increments the affected team version exactly once'
);
select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join public.tournament_roster_reservations reservation
      on reservation.invited_guest_id=ranked.athlete_id
    where ranked.roster_ordinal=3
      and reservation.tournament_id in (
        '25000000-0000-4000-8000-000000000002',
        '25000000-0000-4000-8000-000000000003'
      )
  ),
  0,
  'a conflict in one tournament does not block other reservation claims'
);
select is(
  (
    select count(*)::integer
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    join public.tournament_participants participant on participant.user_id=athlete.user_id
    where ranked.roster_ordinal=3
  ),
  3,
  'conflict isolation preserves the competing row and links the other two teams'
);
select is(
  (
    select count(*)::integer
    from public.tournament_teams team
    join complete_football_creators creator on creator.tournament_id=team.tournament_id
    where (creator.creator_role='manager' and team.version=2)
       or (creator.creator_role in ('coach','player') and team.version=2)
  ),
  3,
  'each successful activation link increments only its team version once'
);

-- Staff-created teams have no playing captain until an authorized owner/admin
-- assigns one.  NULL captain IDs must never turn an unrelated actor into one.
select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='coach';
select throws_ok(
  format(
    $$select public.update_team_presentation(%L,1,'Unauthorized Rename',null,null)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    )
  ),
  '42501','FAWZ_CAPTAIN_REQUIRED',
  'an unrelated actor cannot rename a staff-created Football team'
);
select throws_ok(
  format(
    $$select public.transfer_team_captain(%L,%L,%s)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=1
    ),
    (
      select team.version
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    )
  ),
  '42501','FAWZ_CAPTAIN_REQUIRED',
  'an unrelated actor cannot transfer a staff-created Football captaincy'
);
reset role;
select is(
  (
    select team.name||':'||coalesce(team.captain_user_id::text,'null')||':'||
      team.owner_user_id::text
    from public.tournament_teams team
    where team.tournament_id='25000000-0000-4000-8000-000000000001'
  ),
  (
    select 'Manager Creator FC:null:'||creator.user_id::text
    from complete_football_creators creator
    where creator.creator_role='manager'
  ),
  'denied staff-team commands preserve presentation, captain, and owner'
);

update public.profiles profile
set activated_at=null
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=1
  and profile.id=athlete.user_id;
select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='manager';
select throws_ok(
  format(
    $$select public.transfer_team_captain(%L,%L,%s)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=1
    ),
    (
      select team.version
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    )
  ),
  '23514','FAWZ_GENDER_REQUIRED',
  'even the owner cannot transfer captaincy to an inactive playing participant'
);
reset role;
update public.profiles profile
set activated_at=now()
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
where ranked.roster_ordinal=1
  and profile.id=athlete.user_id;

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='manager';
select lives_ok(
  format(
    $$select public.update_team_presentation(%L,%s,'Owner Renamed FC',null,null)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select team.version
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    )
  ),
  'the explicit Football owner can update a staff-created team presentation'
);
select lives_ok(
  format(
    $$select public.transfer_team_captain(%L,%L,%s)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=1
    ),
    (
      select team.version
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    )
  ),
  'the explicit Football owner can assign an active playing captain'
);
reset role;
select is(
  (
    select team.name||':'||team.captain_user_id::text||':'||team.owner_user_id::text
    from public.tournament_teams team
    where team.tournament_id='25000000-0000-4000-8000-000000000001'
  ),
  (
    select 'Owner Renamed FC:'||athlete.user_id::text||':'||creator.user_id::text
    from complete_football_creators creator
    cross join complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    where creator.creator_role='manager' and ranked.roster_ordinal=1
  ),
  'owner-authorized changes preserve owner_user_id while assigning the captain'
);

select tests.authenticate_as(user_id) from complete_football_admin;
select lives_ok(
  format(
    $$select public.update_team_presentation(%L,%s,'Admin Renamed FC',null,null)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000002'
    ),
    (
      select team.version
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000002'
    )
  ),
  'an admin can update a staff-created Football team presentation'
);
select lives_ok(
  format(
    $$select public.transfer_team_captain(%L,%L,%s)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000002'
    ),
    (
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=1
    ),
    (
      select team.version
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000002'
    )
  ),
  'an admin can assign an active playing captain to a staff-created Football team'
);
reset role;
select is(
  (
    select team.name||':'||team.captain_user_id::text||':'||team.owner_user_id::text
    from public.tournament_teams team
    where team.tournament_id='25000000-0000-4000-8000-000000000002'
  ),
  (
    select 'Admin Renamed FC:'||athlete.user_id::text||':'||creator.user_id::text
    from complete_football_creators creator
    cross join complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    where creator.creator_role='coach' and ranked.roster_ordinal=1
  ),
  'admin-authorized changes preserve the stable Football owner'
);

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='manager';

select throws_ok(
  $$select public.create_team(
    '25000000-0000-4000-8000-000000000001',
    jsonb_build_object('name','Cached Legacy FC','role','manager','position',null)
  )$$,
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'cached generic create_team cannot create an incomplete Football team'
);
select throws_ok(
  format(
    $$select * from public.get_team_candidates(%L,'',null,20)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    )
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football team candidate lookup is closed'
);
select throws_ok(
  format(
    $$select public.send_team_invite(%L,1,%L,'substitute','CB',null)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=1
    )
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football invitation creation is closed'
);
select throws_ok(
  format(
    $$select public.captain_update_team_member(%L,%L,1,'substitute','CB')$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select participant.id
      from public.tournament_participants participant
      where participant.tournament_id='25000000-0000-4000-8000-000000000001'
        and participant.team_id is not null
      order by participant.id
      limit 1
    )
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football captain member edits are closed'
);
select throws_ok(
  format(
    $$select public.captain_remove_team_member(%L,%L,1)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000001'
    ),
    (
      select participant.id
      from public.tournament_participants participant
      where participant.tournament_id='25000000-0000-4000-8000-000000000001'
        and participant.team_id is not null
      order by participant.id
      limit 1
    )
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football captain member removal is closed'
);
reset role;

select ok(
  to_regprocedure(
    'public.create_team_with_roster(uuid,text,text,text,jsonb)'
  ) is null,
  'obsolete create_team_with_roster is dropped instead of left executable'
);

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';
select lives_ok(
  $$select public.create_team(
    '25000000-0000-4000-8000-000000000004',
    jsonb_build_object(
      'name','Non-Football Control Team',
      'role','starter',
      'position',null,
      'crest_url',null,
      'club_code',null
    )
  )$$,
  'generic non-Football create_team remains compatible'
);
reset role;
select is(
  (
    select count(*)::integer
    from public.tournament_teams
    where tournament_id='25000000-0000-4000-8000-000000000004'
  ),
  1,
  'non-Football control creates exactly one team'
);

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  '25000000-0000-4000-8000-000000000004',
  athlete.user_id,
  team.id,
  false,'starter',null
from complete_football_ranked ranked
join complete_football_athletes athlete using(athlete_id)
cross join public.tournament_teams team
where ranked.roster_ordinal=1
  and team.tournament_id='25000000-0000-4000-8000-000000000004';

select tests.authenticate_as(user_id)
from complete_football_creators
where creator_role='player';
select lives_ok(
  format(
    $$select public.update_team_presentation(%L,1,'Padel Presentation Preserved',null,null)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000004'
    )
  ),
  'the non-Football captain retains presentation authority'
);
select lives_ok(
  format(
    $$select public.transfer_team_captain(%L,%L,2)$$,
    (
      select team.id
      from public.tournament_teams team
      where team.tournament_id='25000000-0000-4000-8000-000000000004'
    ),
    (
      select athlete.user_id
      from complete_football_ranked ranked
      join complete_football_athletes athlete using(athlete_id)
      where ranked.roster_ordinal=1
    )
  ),
  'the non-Football captain retains captain-transfer authority'
);
reset role;
select is(
  (
    select team.name||':'||team.captain_user_id::text||':'||
      coalesce(team.owner_user_id::text,'null')
    from public.tournament_teams team
    where team.tournament_id='25000000-0000-4000-8000-000000000004'
  ),
  (
    select 'Padel Presentation Preserved:'||athlete.user_id::text||':'||
      creator.user_id::text
    from complete_football_ranked ranked
    join complete_football_athletes athlete using(athlete_id)
    cross join complete_football_creators creator
    where ranked.roster_ordinal=1 and creator.creator_role='player'
  ),
  'non-Football presentation and captain transfer preserve the stable owner'
);

select * from finish();
rollback;
