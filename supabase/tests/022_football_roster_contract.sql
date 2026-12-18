begin;
select plan(60);
grant select on public.tournament_participants to authenticated;

create temporary table football_roster_users (
  identity_key text primary key,
  email text not null unique,
  user_id uuid not null unique,
  user_kind text not null,
  ordinal integer
);

insert into football_roster_users(identity_key,email,user_id,user_kind,ordinal)
select identity_key,email,tests.create_user(email,'male'),user_kind,ordinal
from (values
  ('admin','football-roster-admin@example.test','admin',null),
  ('captain','football-roster-captain@example.test','main_player',1),
  ('player_02','football-roster-player-02@example.test','main_player',2),
  ('player_03','football-roster-player-03@example.test','main_player',3),
  ('player_04','football-roster-player-04@example.test','main_player',4),
  ('player_05','football-roster-player-05@example.test','main_player',5),
  ('player_06','football-roster-player-06@example.test','main_player',6),
  ('player_07','football-roster-player-07@example.test','main_player',7),
  ('player_08','football-roster-player-08@example.test','main_player',8),
  ('player_09','football-roster-player-09@example.test','main_player',9),
  ('player_10','football-roster-player-10@example.test','main_player',10),
  ('player_11','football-roster-player-11@example.test','main_player',11),
  ('player_12','football-roster-player-12@example.test','main_player',12),
  ('player_13','football-roster-player-13@example.test','main_player',13),
  ('player_14','football-roster-player-14@example.test','main_player',14),
  ('coach','football-roster-coach@example.test','staff',null),
  ('manager','football-roster-manager@example.test','staff',null),
  ('extra_player','football-roster-extra-player@example.test','extra_player',15),
  ('extra_coach','football-roster-extra-coach@example.test','extra_staff',null),
  ('extra_manager','football-roster-extra-manager@example.test','extra_staff',null)
) fixture(identity_key,email,user_kind,ordinal);

insert into football_roster_users(identity_key,email,user_id,user_kind,ordinal)
select
  'formation_'||lpad(n::text,2,'0'),
  'football-formation-player-'||lpad(n::text,2,'0')||'@example.test',
  tests.create_user('football-formation-player-'||lpad(n::text,2,'0')||'@example.test','male'),
  'formation_player',
  n
from generate_series(1,28) n;

create temporary table football_roster_context as
select
  (array_agg(user_id) filter(where identity_key='admin'))[1] as admin_id,
  (array_agg(user_id) filter(where identity_key='captain'))[1] as captain_id,
  (array_agg(user_id) filter(where identity_key='coach'))[1] as coach_id,
  (array_agg(user_id) filter(where identity_key='manager'))[1] as manager_id,
  (array_agg(user_id) filter(where identity_key='extra_player'))[1] as extra_player_id,
  (array_agg(user_id) filter(where identity_key='extra_coach'))[1] as extra_coach_id,
  (array_agg(user_id) filter(where identity_key='extra_manager'))[1] as extra_manager_id,
  array_agg(user_id order by ordinal) filter(where user_kind='formation_player') as formation_player_ids,
  '21000000-0000-4000-8000-000000000001'::uuid as tournament_id,
  '21000000-0000-4000-8000-000000000002'::uuid as formation_tournament_id,
  '22000000-0000-4000-8000-000000000001'::uuid as team_id,
  '22000000-0000-4000-8000-000000000002'::uuid as opponent_team_id,
  '22000000-0000-4000-8000-000000000003'::uuid as third_team_id,
  '23000000-0000-4000-8000-000000000001'::uuid as match_id,
  '23000000-0000-4000-8000-000000000002'::uuid as nullable_match_id,
  '21000000-0000-4000-8000-000000000003'::uuid as nonfootball_tournament_id
from football_roster_users;

grant select on football_roster_users,football_roster_context to authenticated;

update public.profiles profile
set activated_at=now(),project_start_date=current_date-interval '1 year'
from football_roster_users fixture
where profile.id=fixture.user_id;

select tests.grant_role(admin_id,'admin') from football_roster_context;

insert into public.player_sport_profiles(user_id,sport_id,position)
select
  fixture.user_id,
  (select id from public.sports where key='football'),
  case when fixture.identity_key='captain' then 'goalkeeper' else 'midfielder' end
from football_roster_users fixture
where fixture.user_kind in ('main_player','extra_player','formation_player');

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
values(
  '21000000-0000-4000-8000-000000000001',
  (select id from public.sports where key='football'),
  'Football Roster Contract Fixture','team',11,16,16,true,
  18,'upcoming','football_balanced_league_playoffs',2098,'male','team_or_free_agent'
);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy,
  registration_open,roster_locked,version
)
values(
  '21000000-0000-4000-8000-000000000002',
  (select id from public.sports where key='football'),
  'Football Formation Contract Fixture','team',11,16,16,true,
  18,'upcoming','football_balanced_league_playoffs',2097,'male','team_or_free_agent',
  false,false,0
);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
values(
  '21000000-0000-4000-8000-000000000003',
  (select id from public.sports where key='padel'),
  'Non-Football Role Contract Fixture','team',2,2,2,false,
  16,'upcoming','padel_groups_knockout',2096,'male','team_only'
);

insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select team_id,tournament_id,'Contract FC',captain_id,captain_id,'team',false,1
from football_roster_context;

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  context.tournament_id,
  fixture.user_id,
  context.team_id,
  false,
  case when fixture.ordinal<=11 then 'starter' else 'substitute' end,
  case when fixture.identity_key='captain' then 'goalkeeper' else 'midfielder' end
from football_roster_users fixture
cross join football_roster_context context
where fixture.user_kind='main_player';

-- Exercise the complete composition directly, then remove staff so the same
-- identities can prove the role-aware invitation path below.
insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select context.tournament_id,fixture.user_id,context.team_id,false,fixture.identity_key,null
from football_roster_users fixture
cross join football_roster_context context
where fixture.identity_key in ('coach','manager');

select lives_ok(
  $$select private.assert_roster_ready('22000000-0000-4000-8000-000000000001')$$,
  '14 players, one coach and one manager is ready'
);

update public.tournament_participants participant
set position='حارس مرمى'
from football_roster_context context
where participant.tournament_id=context.tournament_id
  and participant.team_id=context.team_id
  and participant.user_id=context.captain_id;

select lives_ok(
  $$select private.assert_roster_ready('22000000-0000-4000-8000-000000000001')$$,
  'an Arabic goalkeeper position satisfies Football readiness'
);

update public.tournament_participants participant
set position='goalkeeper'
from football_roster_context context
where participant.tournament_id=context.tournament_id
  and participant.team_id=context.team_id
  and participant.user_id=context.captain_id;

select throws_ok(
  $$select private.assert_membership_assignment(
    '21000000-0000-4000-8000-000000000001',
    (select extra_player_id from football_roster_context),
    'substitute','CM','22000000-0000-4000-8000-000000000001'
  )$$,
  '23514','FAWZ_TEAM_FULL','a fifteenth Football player is rejected'
);

select throws_ok(
  $$select private.assert_membership_assignment(
    '21000000-0000-4000-8000-000000000001',
    (select extra_coach_id from football_roster_context),
    'coach',null,'22000000-0000-4000-8000-000000000001'
  )$$,
  '23514','FAWZ_TEAM_FULL','a second Football coach is rejected'
);

select throws_ok(
  $$select private.assert_membership_assignment(
    '21000000-0000-4000-8000-000000000001',
    (select extra_manager_id from football_roster_context),
    'manager',null,'22000000-0000-4000-8000-000000000001'
  )$$,
  '23514','FAWZ_TEAM_FULL','a second Football manager is rejected'
);

select throws_ok(
  $$select private.assert_membership_assignment(
    '21000000-0000-4000-8000-000000000001',
    (select extra_player_id from football_roster_context),
    'starter','CM','22000000-0000-4000-8000-000000000001'
  )$$,
  '23514','FAWZ_TEAM_FULL','a seventeenth Football roster member is rejected'
);

select throws_ok(
  $$select private.assert_membership_assignment(
    '21000000-0000-4000-8000-000000000003',
    (select captain_id from football_roster_context),
    'coach',null,null
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','non-Football team membership rejects a coach role'
);

create function pg_temp.assert_captain_role_edit_rejected(p_role text)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_staff_user_id uuid;
begin
  select case p_role
    when 'coach' then context.coach_id
    when 'manager' then context.manager_id
  end into v_staff_user_id
  from pg_temp.football_roster_context context;

  delete from public.tournament_participants
  where tournament_id='21000000-0000-4000-8000-000000000001'
    and user_id=v_staff_user_id;

  perform public.captain_update_team_member(
    '22000000-0000-4000-8000-000000000001',
    (select participant.id
     from public.tournament_participants participant
     where participant.tournament_id='21000000-0000-4000-8000-000000000001'
       and participant.user_id=(select captain_id from pg_temp.football_roster_context)),
    1,p_role,null
  );
  raise exception 'FAWZ_TEST_CAPTAIN_ROLE_EDIT_ACCEPTED' using errcode='P0001';
end;
$$;

create function pg_temp.assert_roster_with_staff_captain_ready()
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  update public.tournament_teams team
  set captain_user_id=context.coach_id
  from pg_temp.football_roster_context context
  where team.id=context.team_id;
  perform private.assert_roster_ready('22000000-0000-4000-8000-000000000001');
  update public.tournament_teams team
  set captain_user_id=context.captain_id
  from pg_temp.football_roster_context context
  where team.id=context.team_id;
end;
$$;

select tests.authenticate_as(captain_id) from football_roster_context;

select throws_ok(
  $$select pg_temp.assert_captain_role_edit_rejected('coach')$$,
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED','legacy captain edits cannot change a Football member to coach'
);

select throws_ok(
  $$select pg_temp.assert_captain_role_edit_rejected('manager')$$,
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED','legacy captain edits cannot change a Football member to manager'
);

reset role;

select lives_ok(
  $$select pg_temp.assert_roster_with_staff_captain_ready()$$,
  'complete Football roster readiness is independent of the presentation captain role'
);

create function pg_temp.assert_football_roster_without(p_user_id uuid)
returns void
language plpgsql
as $$
begin
  delete from public.tournament_participants
  where tournament_id='21000000-0000-4000-8000-000000000001'
    and user_id=p_user_id;
  perform private.assert_roster_ready('22000000-0000-4000-8000-000000000001');
end;
$$;

create function pg_temp.assert_football_roster_with_null_role(p_user_id uuid)
returns void
language plpgsql
as $$
begin
  update public.tournament_participants
  set team_role=null
  where tournament_id='21000000-0000-4000-8000-000000000001'
    and user_id=p_user_id;
  perform private.assert_roster_ready('22000000-0000-4000-8000-000000000001');
  raise exception 'FAWZ_TEST_ROSTER_WAS_READY' using errcode='P0001';
end;
$$;

create function pg_temp.football_roster_is_unready(p_team_id uuid)
returns boolean
language plpgsql
as $$
declare
  v_state text;
  v_message text;
begin
  perform private.assert_roster_ready(p_team_id);
  return false;
exception when others then
  get stacked diagnostics v_state=returned_sqlstate,v_message=message_text;
  return v_state='23514' and v_message='FAWZ_NOT_ELIGIBLE';
end;
$$;

-- throws_ok catches each expected error in a PostgreSQL subtransaction, so
-- these savepoint-backed mutations restore the complete fixture automatically.
select throws_ok(
  $$select pg_temp.assert_football_roster_without(
    (select user_id from football_roster_users where user_kind='main_player' and ordinal=14)
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','13 players, one coach and one manager is not ready'
);

select throws_ok(
  $$select pg_temp.assert_football_roster_without(
    (select coach_id from football_roster_context)
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','14 players and one manager without a coach is not ready'
);

select throws_ok(
  $$select pg_temp.assert_football_roster_without(
    (select manager_id from football_roster_context)
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','14 players and one coach without a manager is not ready'
);

select throws_ok(
  $$select pg_temp.assert_football_roster_with_null_role(
    (select user_id from football_roster_users where user_kind='main_player' and ordinal=14)
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','16 members with only 13 player roles is not ready'
);

select throws_ok(
  $$select pg_temp.assert_football_roster_with_null_role(
    (select coach_id from football_roster_context)
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','16 members without a coach role is not ready'
);

select throws_ok(
  $$select pg_temp.assert_football_roster_with_null_role(
    (select manager_id from football_roster_context)
  )$$,
  '23514','FAWZ_NOT_ELIGIBLE','16 members without a manager role is not ready'
);

delete from public.tournament_participants participant
using football_roster_context context
where participant.tournament_id=context.tournament_id
  and participant.user_id in (context.coach_id,context.manager_id);

select tests.authenticate_as(admin_id) from football_roster_context;

select is(
  (select readiness.details
   from public.get_tournament_readiness('21000000-0000-4000-8000-000000000001') readiness
   where readiness.code='FOOTBALL_ROSTER_COMPOSITION'
     and readiness.entity_id='22000000-0000-4000-8000-000000000001'),
  jsonb_build_object(
    'players',14,'players_required',14,
    'coaches',0,'coaches_required',1,
    'managers',0,'managers_required',1,
    'team_name','Contract FC',
    'goalkeepers',1,'goalkeepers_required',1,
    'total',14,'total_required',16
  ),
  'Football readiness exposes exact structured composition details'
);

reset role;

select tests.authenticate_as(captain_id) from football_roster_context;

select throws_ok(
  format(
    $sql$select public.send_team_invite(%L,1,%L,'coach',null,'Coach invitation')$sql$,
    (select team_id from football_roster_context),
    (select coach_id from football_roster_context)
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy captain invitations cannot add a Football coach'
);

select throws_ok(
  format(
    $sql$select public.send_team_invite(%L,1,%L,'manager',null,'Manager invitation')$sql$,
    (select team_id from football_roster_context),
    (select manager_id from football_roster_context)
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy captain invitations cannot add a Football manager'
);

select throws_ok(
  format(
    $sql$select public.send_team_invite(%L,1,%L,'starter','midfielder','Player invitation')$sql$,
    (select team_id from football_roster_context),
    (select extra_coach_id from football_roster_context)
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy captain invitations cannot add a Football player'
);

select throws_ok(
  format(
    $sql$select * from public.get_team_candidates(%L,'',null,20)$sql$,
    (select team_id from football_roster_context)
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football candidate search cannot extend the roster'
);

reset role;

select is(
  (select count(*)::integer from public.team_invites invite,football_roster_context context
   where invite.tournament_id=context.tournament_id),
  0,
  'rejected legacy Football commands create no invitation rows'
);

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select context.tournament_id,fixture.user_id,context.team_id,false,fixture.identity_key,null
from football_roster_users fixture
cross join football_roster_context context
where fixture.identity_key in ('coach','manager');

select tests.authenticate_as(coach_id) from football_roster_context;
select ok(
  not ((public.get_registration_state('21000000-0000-4000-8000-000000000001')->'allowed_actions') ? 'accept_team_invite'),
  'a directly materialized Football coach has no invitation action'
);
select ok(
  not ((public.get_registration_state('21000000-0000-4000-8000-000000000001')->'blocking_codes') ? 'SPORT_PROFILE_REQUIRED'),
  'a materialized coach still needs no Football player profile'
);
reset role;
select is(
  (select participant.team_role
   from public.tournament_participants participant,football_roster_context context
   where participant.tournament_id=context.tournament_id and participant.user_id=context.coach_id),
  'coach',
  'direct immediate registration preserves the coach role'
);

select tests.authenticate_as(manager_id) from football_roster_context;
select ok(
  not ((public.get_registration_state('21000000-0000-4000-8000-000000000001')->'allowed_actions') ? 'accept_team_invite'),
  'a directly materialized Football manager has no invitation action'
);
select ok(
  not ((public.get_registration_state('21000000-0000-4000-8000-000000000001')->'blocking_codes') ? 'SPORT_PROFILE_REQUIRED'),
  'a materialized manager still needs no Football player profile'
);
reset role;
select is(
  (select participant.team_role
   from public.tournament_participants participant,football_roster_context context
   where participant.tournament_id=context.tournament_id and participant.user_id=context.manager_id),
  'manager',
  'direct immediate registration preserves the manager role'
);

-- Preserve independent coverage of lineup/event/captain rules even while the
-- pre-Task-4 invitation assertions above are RED.
insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select context.tournament_id,fixture.user_id,context.team_id,false,fixture.identity_key,null
from football_roster_users fixture
cross join football_roster_context context
where fixture.identity_key in ('coach','manager')
on conflict(tournament_id,user_id) do update
set team_id=excluded.team_id,
    is_free_agent=excluded.is_free_agent,
    team_role=excluded.team_role,
    position=excluded.position;

update public.tournament_teams team
set captain_user_id=context.coach_id
from football_roster_context context
where team.id=context.team_id;

select tests.authenticate_as(coach_id) from football_roster_context;

select ok(
  not ((public.get_registration_state('21000000-0000-4000-8000-000000000001')->'allowed_actions') ? 'manage_roster'),
  'a staff captain fixture does not receive manage_roster'
);

reset role;
update public.tournament_teams team
set captain_user_id=context.captain_id
from football_roster_context context
where team.id=context.team_id;

select tests.authenticate_as(captain_id) from football_roster_context;

select ok(
  (public.get_registration_state('21000000-0000-4000-8000-000000000001')->'allowed_actions') ? 'manage_roster',
  'Football captain registration state includes manage_roster'
);

reset role;

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select tournament.id,fixture.user_id,null,true,null,'midfielder'
from football_roster_users fixture
cross join football_roster_context context
cross join lateral (values(context.tournament_id),(context.formation_tournament_id)) tournament(id)
where fixture.user_kind='formation_player';

select tests.authenticate_as(admin_id) from football_roster_context;

select is(
  (public.admin_preview_free_agent_formation(
    '21000000-0000-4000-8000-000000000001',
    (select formation_player_ids[1:2] from football_roster_context)
  )->>'valid')::boolean,
  true,
  '28 Football free players form a valid pool'
);

select is(
  (public.admin_preview_free_agent_formation(
    '21000000-0000-4000-8000-000000000001',
    (select formation_player_ids[1:2] from football_roster_context)
  )->>'team_count')::integer,
  2,
  '28 Football free players form two teams'
);

select is(
  (public.admin_preview_free_agent_formation(
    '21000000-0000-4000-8000-000000000001',
    (select formation_player_ids[1:2] from football_roster_context)
  )->>'players_per_team')::integer,
  14,
  'Football free-agent formation uses 14 players per team'
);

select is(
  (public.admin_preview_free_agent_formation(
    '21000000-0000-4000-8000-000000000001',
    (select formation_player_ids[1:2] from football_roster_context)
  )->>'remainder')::integer,
  0,
  '28 Football free players leave no remainder'
);

reset role;
delete from public.tournament_participants participant
using football_roster_users fixture,football_roster_context context
where participant.tournament_id=context.tournament_id
  and participant.user_id=fixture.user_id
  and fixture.identity_key='formation_28';

select tests.authenticate_as(admin_id) from football_roster_context;
select is(
  (public.admin_preview_free_agent_formation(
    '21000000-0000-4000-8000-000000000001',
    (select formation_player_ids[1:2] from football_roster_context)
  )->>'valid')::boolean,
  false,
  '27 Football free players cannot form complete teams'
);

select lives_ok(
  $$select public.admin_form_free_agent_teams(
    '21000000-0000-4000-8000-000000000002',
    0,
    (select formation_player_ids[1:2] from football_roster_context),
    'football-roster-contract-seed'
  )$$,
  '28 Football free players form two deterministic teams'
);

reset role;

select is(
  (select count(*)::integer
   from public.tournament_teams team,football_roster_context context
   where team.tournament_id=context.formation_tournament_id),
  2,
  'actual Football formation creates exactly two teams'
);

select is(
  (select count(*)::integer
   from public.tournament_teams team,football_roster_context context
   where team.tournament_id=context.formation_tournament_id
     and (select count(*) from public.tournament_participants participant
          where participant.team_id=team.id
            and participant.team_role in ('starter','substitute'))=14),
  2,
  'each formed Football team contains exactly 14 player-role participants'
);

select is(
  (select count(*)::integer
   from public.tournament_teams team,football_roster_context context
   where team.tournament_id=context.formation_tournament_id
     and not exists(
       select 1 from public.tournament_participants participant
       where participant.team_id=team.id and participant.team_role in ('coach','manager')
     )),
  2,
  'actual Football formation synthesizes no coach or manager rows'
);

select is(
  (select count(*)::integer
   from public.tournament_participants participant,football_roster_context context
   where participant.tournament_id=context.formation_tournament_id
     and participant.team_id is not null
     and not participant.is_free_agent),
  28,
  'actual Football formation assigns all 28 free players exactly once'
);

select is(
  (select count(*)::integer
   from public.tournament_teams team,football_roster_context context
   where team.tournament_id=context.formation_tournament_id
     and pg_temp.football_roster_is_unready(team.id)),
  2,
  'both formed Football teams remain unready until staff are added'
);

insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select opponent_team_id,tournament_id,'Contract Opponent',formation_player_ids[1],formation_player_ids[1],'team',false,1
from football_roster_context;

insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select third_team_id,tournament_id,'Contract Third Team',formation_player_ids[3],formation_player_ids[3],'team',false,1
from football_roster_context;

update public.tournament_participants participant
set team_id=context.third_team_id,is_free_agent=false,team_role='starter'
from football_roster_users fixture,football_roster_context context
where participant.tournament_id=context.tournament_id
  and participant.user_id=fixture.user_id
  and fixture.user_kind='formation_player'
  and fixture.ordinal<=11;

insert into public.tournament_matches(
  id,tournament_id,sport_id,stage,round,match_order,
  participant_a_id,participant_b_id,participant_a_type,status,is_live,
  scheduled_at,venue,version
)
select
  context.match_id,context.tournament_id,tournament.sport_id,'league',1,1,
  context.team_id,context.opponent_team_id,'team','scheduled',false,
  now()+interval '1 day','Test Pitch',0
from football_roster_context context
join public.tournaments tournament on tournament.id=context.tournament_id;

insert into public.tournament_matches(
  id,tournament_id,sport_id,stage,round,match_order,
  participant_a_id,participant_b_id,participant_a_type,status,is_live,
  scheduled_at,venue,version
)
select
  context.nullable_match_id,context.tournament_id,tournament.sport_id,'league',1,2,
  context.team_id,null,'team','scheduled',false,
  now()+interval '2 days','Nullable Slot Pitch',0
from football_roster_context context
join public.tournaments tournament on tournament.id=context.tournament_id;

select tests.authenticate_as(admin_id) from football_roster_context;

select throws_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_build_array(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',null
    ))
     from public.tournament_participants participant,football_roster_context context
     where participant.tournament_id=context.tournament_id and participant.user_id=context.coach_id)
  ),
  '23514','FAWZ_LINEUP_ROLE_NOT_PLAYING','a coach cannot enter a playing lineup'
);

reset role;
delete from public.match_lineup_publications publication
using football_roster_context context
where publication.match_id=context.match_id and publication.team_id=context.team_id;

select tests.authenticate_as(admin_id) from football_roster_context;
select throws_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_build_array(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',null
    ))
     from public.tournament_participants participant,football_roster_context context
     where participant.tournament_id=context.tournament_id and participant.user_id=context.manager_id)
  ),
  '23514','FAWZ_LINEUP_ROLE_NOT_PLAYING','a manager cannot enter a playing lineup'
);

reset role;
delete from public.match_lineup_publications publication
using football_roster_context context
where publication.match_id=context.match_id and publication.team_id=context.team_id;

select tests.authenticate_as(admin_id) from football_roster_context;
select throws_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_agg(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',participant.position
    ) order by fixture.ordinal)
     from public.tournament_participants participant
     join football_roster_users fixture on fixture.user_id=participant.user_id
     cross join football_roster_context context
     where participant.tournament_id=context.tournament_id
       and participant.team_id=context.team_id
       and fixture.user_kind='main_player'
       and fixture.ordinal<=10)
  ),
  '23514','FAWZ_LINEUP_STARTER_COUNT','ten Football starters cannot be published'
);

reset role;
delete from public.match_lineup_publications publication
using football_roster_context context
where publication.match_id=context.match_id and publication.team_id=context.team_id;

select tests.authenticate_as(admin_id) from football_roster_context;
select throws_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_agg(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',participant.position
    ) order by fixture.ordinal)
     from public.tournament_participants participant
     join football_roster_users fixture on fixture.user_id=participant.user_id
     cross join football_roster_context context
     where participant.tournament_id=context.tournament_id
       and participant.team_id=context.team_id
       and fixture.user_kind='main_player'
       and fixture.ordinal<=12)
  ),
  '23514','FAWZ_LINEUP_STARTER_COUNT','twelve Football starters cannot be published'
);

reset role;
delete from public.match_lineup_publications publication
using football_roster_context context
where publication.match_id=context.match_id and publication.team_id=context.team_id;

select tests.authenticate_as(admin_id) from football_roster_context;
select lives_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_agg(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',participant.position
    ) order by fixture.ordinal)
     from public.tournament_participants participant
     join football_roster_users fixture on fixture.user_id=participant.user_id
     cross join football_roster_context context
     where participant.tournament_id=context.tournament_id
       and participant.team_id=context.team_id
       and fixture.user_kind='main_player'
       and fixture.ordinal<=11)
  ),
  'exactly eleven Football starters can be published while three players are omitted'
);

reset role;
select is(
  (select count(*)::integer
   from public.match_lineups lineup,football_roster_context context
   where lineup.match_id=context.match_id and lineup.team_id=context.team_id),
  11,
  'the eleven-starter lineup omits the three remaining registered players'
);

select tests.authenticate_as(admin_id) from football_roster_context;
select lives_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,1,%L::jsonb)',
    (select match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_agg(jsonb_build_object(
      'participant_id',participant.id,
      'role',case when fixture.ordinal<=11 then 'starter' else 'substitute' end,
      'position',participant.position
    ) order by fixture.ordinal)
     from public.tournament_participants participant
     join football_roster_users fixture on fixture.user_id=participant.user_id
     cross join football_roster_context context
     where participant.tournament_id=context.tournament_id
       and participant.team_id=context.team_id
       and fixture.user_kind='main_player')
  ),
  'the three remaining registered players can be published as substitutes'
);

reset role;
select is(
  (select count(*)::integer
   from public.match_lineups lineup,football_roster_context context
   where lineup.match_id=context.match_id and lineup.team_id=context.team_id
     and lineup.lineup_role='starter'),
  11,
  'the full Football lineup still stores exactly eleven starters'
);

select is(
  (select count(*)::integer
   from public.match_lineups lineup,football_roster_context context
   where lineup.match_id=context.match_id and lineup.team_id=context.team_id
     and lineup.lineup_role='substitute'),
  3,
  'the full Football lineup stores the other three players as substitutes'
);

select is(
  (select count(*)::integer
   from public.match_lineups lineup
   join public.tournament_participants participant on participant.id=lineup.participant_id
   cross join football_roster_context context
   where lineup.match_id=context.match_id and lineup.team_id=context.team_id
     and participant.team_role in ('coach','manager')),
  0,
  'published Football lineups contain no staff participants'
);

select tests.authenticate_as(admin_id) from football_roster_context;
select throws_ok(
  format(
    'select public.admin_upsert_match_event(%L,0,null,%L::jsonb)',
    (select match_id from football_roster_context),
    (select jsonb_build_object(
      'event_type','goal','minute',10,'team_id',team_id,'user_id',coach_id
    ) from football_roster_context)
  ),
  '23514','FAWZ_LINEUP_ROLE_NOT_PLAYING','a coach cannot own a playing match event'
);

reset role;
delete from public.match_events event
using football_roster_context context
where event.match_id=context.match_id;
update public.tournament_matches match
set version=0
from football_roster_context context
where match.id=context.match_id;

select tests.authenticate_as(admin_id) from football_roster_context;
select throws_ok(
  format(
    'select public.admin_upsert_match_event(%L,0,null,%L::jsonb)',
    (select match_id from football_roster_context),
    (select jsonb_build_object(
      'event_type','goal','minute',11,'team_id',team_id,'user_id',manager_id
    ) from football_roster_context)
  ),
  '23514','FAWZ_LINEUP_ROLE_NOT_PLAYING','a manager cannot own a playing match event'
);

reset role;
delete from public.match_events event
using football_roster_context context
where event.match_id=context.match_id;
update public.tournament_matches match
set version=0
from football_roster_context context
where match.id=context.match_id;

select tests.authenticate_as(admin_id) from football_roster_context;

select throws_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select nullable_match_id from football_roster_context),
    (select third_team_id from football_roster_context),
    (select jsonb_agg(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',participant.position
    ) order by fixture.ordinal)
     from public.tournament_participants participant
     join football_roster_users fixture on fixture.user_id=participant.user_id
     cross join football_roster_context context
     where participant.tournament_id=context.tournament_id
       and participant.team_id=context.third_team_id
       and fixture.user_kind='formation_player'
       and fixture.ordinal<=11)
  ),
  '23503','FAWZ_VALIDATION_FAILED',
  'a third same-tournament team cannot publish into a nullable match slot'
);

reset role;
delete from public.match_lineup_publications publication
using football_roster_context context
where publication.match_id=context.nullable_match_id;

select tests.authenticate_as(admin_id) from football_roster_context;

select lives_ok(
  format(
    'select public.admin_publish_match_lineup(%L,%L,0,%L::jsonb)',
    (select nullable_match_id from football_roster_context),
    (select team_id from football_roster_context),
    (select jsonb_agg(jsonb_build_object(
      'participant_id',participant.id,'role','starter','position',participant.position
    ) order by fixture.ordinal)
     from public.tournament_participants participant
     join football_roster_users fixture on fixture.user_id=participant.user_id
     cross join football_roster_context context
     where participant.tournament_id=context.tournament_id
       and participant.team_id=context.team_id
       and fixture.user_kind='main_player'
       and fixture.ordinal<=11)
  ),
  'the actual non-null match team can publish into a nullable-slot match'
);

select throws_ok(
  format(
    'select public.admin_upsert_match_event(%L,0,null,%L::jsonb)',
    (select nullable_match_id from football_roster_context),
    (select jsonb_build_object(
      'event_type','goal','minute',12,'team_id',third_team_id,'user_id',formation_player_ids[3]
    ) from football_roster_context)
  ),
  '23503','FAWZ_VALIDATION_FAILED',
  'a third same-tournament team cannot own an event through a nullable match slot'
);

select throws_ok(
  format(
    'select public.admin_upsert_match_event(%L,0,null,%L::jsonb)',
    (select nullable_match_id from football_roster_context),
    (select jsonb_build_object(
      'event_type','team_note','minute',12,'team_id',third_team_id
    ) from football_roster_context)
  ),
  '23503','FAWZ_VALIDATION_FAILED',
  'a team-only event cannot use a third team through a nullable match slot'
);

reset role;
delete from public.match_events event
using football_roster_context context
where event.match_id=context.nullable_match_id;
update public.tournament_matches match
set version=0
from football_roster_context context
where match.id=context.nullable_match_id;

select tests.authenticate_as(admin_id) from football_roster_context;

select lives_ok(
  format(
    'select public.admin_upsert_match_event(%L,0,null,%L::jsonb)',
    (select nullable_match_id from football_roster_context),
    (select jsonb_build_object(
      'event_type','goal','minute',13,'team_id',team_id,'user_id',captain_id
    ) from football_roster_context)
  ),
  'the actual non-null match team can own an event in a nullable-slot match'
);

reset role;

create temporary table football_transfer_context as
select team.version as team_version
from public.tournament_teams team,football_roster_context context
where team.id=context.team_id;
grant select on football_transfer_context to authenticated;

select tests.authenticate_as(captain_id) from football_roster_context;
select throws_ok(
  format(
    'select public.transfer_team_captain(%L,%L,%s)',
    (select team_id from football_roster_context),
    (select coach_id from football_roster_context),
    (select team_version from football_transfer_context)
  ),
  '23514','FAWZ_NOT_ELIGIBLE','captaincy cannot transfer to a coach'
);

reset role;
update public.tournament_teams team
set captain_user_id=context.captain_id,version=transfer.team_version
from football_roster_context context,football_transfer_context transfer
where team.id=context.team_id;

select tests.authenticate_as(captain_id) from football_roster_context;
select throws_ok(
  format(
    'select public.transfer_team_captain(%L,%L,%s)',
    (select team_id from football_roster_context),
    (select manager_id from football_roster_context),
    (select team_version from football_transfer_context)
  ),
  '23514','FAWZ_NOT_ELIGIBLE','captaincy cannot transfer to a manager'
);

reset role;
select * from finish();
rollback;
