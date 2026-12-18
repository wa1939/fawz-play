-- Enforce the Football roster, formation, readiness, and playing-lineup contract.

-- Tightening roster and match attribution rules must never rewrite legacy
-- data. Abort explicitly when existing rows violate the new invariants.
do $$
begin
  if exists(
    select 1
    from public.tournament_teams team
    join public.tournaments tournament on tournament.id=team.tournament_id
    left join public.tournament_participants participant
      on participant.tournament_id=team.tournament_id and participant.team_id=team.id
    where tournament.rules_code='football_balanced_league_playoffs'
    group by team.id
    having count(participant.id) filter(where participant.team_role in ('starter','substitute'))>14
       or count(participant.id) filter(where participant.team_role='coach')>1
       or count(participant.id) filter(where participant.team_role='manager')>1
       or count(participant.id)>16
  ) then
    raise exception 'football roster enforcement: existing Football team exceeds a roster role or total cap';
  end if;

  if exists(
    select 1
    from public.tournament_participants participant
    join public.tournaments tournament on tournament.id=participant.tournament_id
    where participant.team_id is not null
      and tournament.rules_code is distinct from 'football_balanced_league_playoffs'
      and participant.team_role is distinct from 'starter'
  ) then
    raise exception 'football roster enforcement: existing non-Football team member has a non-starter role';
  end if;

  if exists(
    select 1
    from public.tournament_teams team
    join public.tournament_participants participant
      on participant.tournament_id=team.tournament_id
     and participant.team_id=team.id
     and participant.user_id=team.captain_user_id
    where participant.team_role in ('coach','manager')
  ) then
    raise exception 'football roster enforcement: existing team has a staff captain';
  end if;

  if exists(
    select 1
    from public.match_events event
    join public.tournament_matches match on match.id=event.match_id
    where event.team_id is not null
      and event.team_id is distinct from match.participant_a_id
      and event.team_id is distinct from match.participant_b_id
  ) then
    raise exception 'football roster enforcement: existing match event has invalid team attribution';
  end if;

  if exists(
    select 1
    from public.match_events event
    join public.tournament_matches match on match.id=event.match_id
    where event.user_id is not null
      and (
        event.team_id is null
        or (
          event.team_id is distinct from match.participant_a_id
          and event.team_id is distinct from match.participant_b_id
        )
        or not exists(
          select 1
          from public.tournament_participants participant
          where participant.tournament_id=match.tournament_id
            and participant.team_id=event.team_id
            and participant.user_id=event.user_id
            and participant.team_role in ('starter','substitute')
        )
      )
  ) then
    raise exception 'football roster enforcement: existing match event has invalid player attribution';
  end if;

  if exists(
    select 1
    from public.match_lineups lineup
    join public.tournament_participants participant on participant.id=lineup.participant_id
    where participant.team_role is null
       or participant.team_role not in ('starter','substitute')
       or participant.team_id is distinct from lineup.team_id
  ) then
    raise exception 'football roster enforcement: existing match lineup references a non-playing participant';
  end if;

  if exists(
    select 1
    from public.match_lineups lineup
    where lineup.lineup_role not in ('starter','substitute')
  ) then
    raise exception 'football roster enforcement: existing match lineup contains a non-playing lineup role';
  end if;

  if exists(
    select 1
    from public.match_lineups lineup
    join public.tournament_matches match on match.id=lineup.match_id
    where lineup.team_id is distinct from match.participant_a_id
      and lineup.team_id is distinct from match.participant_b_id
  ) then
    raise exception 'football roster enforcement: existing match lineup belongs to a non-participating team';
  end if;
end;
$$;

create or replace function private.assert_player_mutation(
  p_tournament_id uuid,p_mode text default null
)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_actor uuid; v_rule private.sport_registration_rules;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.assert_tournament_gender_eligibility(p_tournament_id,v_actor);
  select * into v_rule from private.sport_registration_rules where sport_id=v_t.sport_id;
  if not found then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='23514'; end if;
  if v_t.status<>'upcoming' or not v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if v_t.registration_deadline is not null and now()>v_t.registration_deadline then raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000'; end if;
  if v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  if p_mode is not null and p_mode not in ('team','free_agent','individual','invite') then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023'; end if;
  if (p_mode='team' and v_t.registration_policy not in ('team_only','team_or_free_agent'))
     or (p_mode='free_agent' and v_t.registration_policy<>'team_or_free_agent')
     or (p_mode='individual' and v_t.registration_policy<>'individual') then
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023';
  end if;
  if p_mode is distinct from 'invite' and v_rule.requires_sport_profile and not exists(
    select 1 from public.player_sport_profiles sp
    where sp.user_id=v_actor and sp.sport_id=v_t.sport_id and nullif(btrim(sp.position),'') is not null
  ) then raise exception 'FAWZ_SPORT_PROFILE_REQUIRED' using errcode='23514'; end if;
  if v_t.rules_code='football_balanced_league_playoffs' and exists(
    select 1 from public.profiles p where p.id=v_actor
      and p.project_start_date is not null
      and p.project_start_date>current_date-interval '6 months'
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  return v_t;
end;
$$;
revoke all on function private.assert_player_mutation(uuid,text) from public,anon,authenticated,service_role;

drop function private.assert_membership_assignment(uuid,uuid,text,text,uuid);

create function private.assert_membership_assignment(
  p_tournament_id uuid,
  p_user_id uuid,
  p_role text,
  p_position text,
  p_team_id uuid default null,
  p_exclude_participant_id uuid default null
)
returns void language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_rule private.sport_registration_rules; v_players integer; v_role_count integer;
begin
  select * into v_t from private.assert_tournament_gender_eligibility(p_tournament_id,p_user_id);
  select * into v_rule from private.sport_registration_rules where sport_id=v_t.sport_id;
  if p_role is null or p_role not in ('starter','substitute','coach','manager') then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='22023'; end if;
  if v_t.rules_code is distinct from 'football_balanced_league_playoffs' and p_role<>'starter' then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  if p_role in ('starter','substitute') and v_rule.requires_position and (
    nullif(btrim(p_position),'') is null or not exists(
      select 1 from public.player_sport_profiles sp
      where sp.user_id=p_user_id and sp.sport_id=v_t.sport_id
        and p_position in (sp.position,sp.secondary_position)
    )
  ) then raise exception 'FAWZ_SPORT_PROFILE_REQUIRED' using errcode='23514'; end if;
  if v_t.rules_code='football_balanced_league_playoffs' and exists(
    select 1 from public.profiles p where p.id=p_user_id
      and p.project_start_date is not null
      and p.project_start_date>current_date-interval '6 months'
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  if p_team_id is not null then
    if not exists(select 1 from public.tournament_teams where id=p_team_id and tournament_id=p_tournament_id) then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
    select count(*) filter(where team_role in ('starter','substitute')),
           count(*) filter(where team_role=p_role)
      into v_players,v_role_count
      from public.tournament_participants
      where team_id=p_team_id
        and id is distinct from p_exclude_participant_id;
    if v_t.rules_code='football_balanced_league_playoffs' then
      if p_role in ('starter','substitute') and v_players>=14 then
        raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
      end if;
      if p_role='coach' and v_role_count>=1 then
        raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
      end if;
      if p_role='manager' and v_role_count>=1 then
        raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
      end if;
    elsif p_role='starter' and v_players>=v_rule.squad_max then
      raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
    end if;
  end if;
end;
$$;
revoke all on function private.assert_membership_assignment(uuid,uuid,text,text,uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.captain_update_team_member(
  p_team_id uuid,p_participant_id uuid,p_expected_team_version bigint,p_role text,p_position text
)
returns public.tournament_participants language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_team public.tournament_teams; v_t public.tournaments; v_p public.tournament_participants;
begin
  v_actor:=private.require_active_user(); select * into v_team from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.lock_tournament(v_team.tournament_id); select * into v_t from public.tournaments where id=v_team.tournament_id for update;
  select * into v_team from public.tournament_teams where id=p_team_id for update;
  if v_team.captain_user_id<>v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  if v_team.version<>p_expected_team_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' or v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  select * into v_p from public.tournament_participants where id=p_participant_id and tournament_id=v_team.tournament_id and team_id=p_team_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_p.user_id=v_team.captain_user_id
     and (p_role is null or p_role not in ('starter','substitute')) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  perform private.assert_membership_assignment(
    v_team.tournament_id,v_p.user_id,p_role,nullif(btrim(p_position),''),p_team_id,v_p.id
  );
  update public.tournament_participants set team_role=p_role,position=nullif(btrim(p_position),'') where id=v_p.id returning * into v_p;
  update public.tournament_teams set version=version+1 where id=p_team_id; return v_p;
end;
$$;

create or replace function private.assert_roster_ready(p_team_id uuid)
returns void language plpgsql stable security definer set search_path='' as $$
declare v_team public.tournament_teams; v_t public.tournaments; v_rule private.sport_registration_rules;
  v_total integer; v_players integer; v_starters integer; v_substitutes integer; v_coaches integer; v_managers integer; v_goalkeepers integer;
begin
  select * into v_team from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from public.tournaments where id=v_team.tournament_id;
  select * into v_rule from private.sport_registration_rules where sport_id=v_t.sport_id;
  select count(*),count(*) filter(where team_role in ('starter','substitute')),
    count(*) filter(where team_role='starter'),count(*) filter(where team_role='substitute'),
    count(*) filter(where team_role='coach'),count(*) filter(where team_role='manager'),
    count(*) filter(
      where team_role in ('starter','substitute')
        and lower(btrim(coalesce(position,''))) in ('goalkeeper','gk','حارس مرمى','حارس')
    )
  into v_total,v_players,v_starters,v_substitutes,v_coaches,v_managers,v_goalkeepers
  from public.tournament_participants where team_id=p_team_id;
  if v_t.registration_policy='individual' then
    if v_team.entry_kind<>'individual' or v_players<>1 or v_starters<>1 or v_substitutes<>0 then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  elsif v_t.rules_code='football_balanced_league_playoffs' then
    if v_total<>16 or v_players<>14 or v_coaches<>1 or v_managers<>1 or v_goalkeepers<1
       or not exists(
         select 1 from public.tournament_participants captain
         where captain.tournament_id=v_team.tournament_id
           and captain.team_id=v_team.id
           and captain.user_id=v_team.captain_user_id
           and captain.team_role in ('starter','substitute')
       ) then
      raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
    end if;
  elsif v_players<>v_rule.team_size or v_starters<>v_rule.team_size or v_substitutes<>0 then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
end;
$$;
revoke all on function private.assert_roster_ready(uuid) from public,anon,authenticated,service_role;

create or replace function public.admin_preview_free_agent_formation(
  p_tournament_id uuid,p_captain_user_ids uuid[]
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_eligible integer;
begin
  perform private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.rules_code is distinct from 'football_balanced_league_playoffs' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  if v_t.registration_policy<>'team_or_free_agent' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  if (select count(distinct captain_id) from unnest(p_captain_user_ids) captain_id)<>coalesce(cardinality(p_captain_user_ids),0) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  if exists(
    select 1 from unnest(p_captain_user_ids) captain_id
    where not exists(
      select 1 from public.tournament_participants participant
      where participant.tournament_id=p_tournament_id
        and participant.user_id=captain_id
        and participant.is_free_agent
        and participant.team_id is null
    )
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  v_eligible:=(
    select count(*) from public.tournament_participants
    where tournament_id=p_tournament_id and is_free_agent and team_id is null
  );
  return jsonb_build_object(
    'valid',v_eligible>=14 and v_eligible%14=0,
    'eligible_players',v_eligible,
    'players_per_team',14,
    'team_count',v_eligible/14,
    'remainder',v_eligible%14,
    'staff_required_per_team',jsonb_build_object('coach',1,'manager',1)
  );
end;
$$;

create or replace function public.admin_form_free_agent_teams(
  p_tournament_id uuid,p_expected_version bigint,p_captain_user_ids uuid[],p_random_seed text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_eligible integer; v_team_count integer; v_players_per_team integer:=14;
  v_captain uuid; v_team_id uuid; v_agent record; v_assigned integer:=0; v_index integer:=0;
begin
  perform private.assert_release_writes_available(); perform private.require_admin();
  if nullif(btrim(p_random_seed),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.rules_code is distinct from 'football_balanced_league_playoffs' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  if v_t.registration_policy<>'team_or_free_agent' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  if v_t.status<>'upcoming' or v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  v_team_count:=coalesce(cardinality(p_captain_user_ids),0);
  if v_team_count=0 or (select count(distinct captain_id) from unnest(p_captain_user_ids) captain_id)<>v_team_count then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  perform 1 from public.tournament_participants where tournament_id=p_tournament_id order by id for update;
  v_eligible:=(
    select count(*) from public.tournament_participants
    where tournament_id=p_tournament_id and is_free_agent and team_id is null
  );
  if v_eligible<v_players_per_team
     or v_eligible%v_players_per_team<>0
     or v_team_count<>v_eligible/v_players_per_team then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  if v_t.max_teams is not null and (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)+v_team_count>v_t.max_teams then
    raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514';
  end if;
  if exists(
    select 1 from unnest(p_captain_user_ids) captain_id
    where not exists(
      select 1 from public.tournament_participants participant
      where participant.tournament_id=p_tournament_id
        and participant.user_id=captain_id
        and participant.is_free_agent
        and participant.team_id is null
    )
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;

  create temporary table if not exists formation_teams(
    ord integer primary key,team_id uuid not null,captain_id uuid not null
  ) on commit drop;
  truncate formation_teams;
  foreach v_captain in array p_captain_user_ids loop
    v_index:=v_index+1;
    insert into public.tournament_teams(tournament_id,name,captain_user_id,entry_kind,is_locked,version)
    values(p_tournament_id,'Team '||v_index,v_captain,'team',false,1) returning id into v_team_id;
    insert into formation_teams values(v_index,v_team_id,v_captain);
    perform private.assert_membership_assignment(
      p_tournament_id,v_captain,'starter',
      (select participant.position from public.tournament_participants participant
       where participant.tournament_id=p_tournament_id and participant.user_id=v_captain),
      v_team_id
    );
    update public.tournament_participants
    set team_id=v_team_id,is_free_agent=false,team_role='starter'
    where tournament_id=p_tournament_id and user_id=v_captain and is_free_agent and team_id is null;
    if not found then raise exception 'FAWZ_CONFLICT' using errcode='40001'; end if;
    v_assigned:=v_assigned+1;
  end loop;
  for v_agent in
    select participant.* from public.tournament_participants participant
    where participant.tournament_id=p_tournament_id and participant.is_free_agent and participant.team_id is null
    order by encode(extensions.digest(p_random_seed||':'||participant.id::text,'sha256'),'hex'),participant.id
  loop
    select formation.team_id into v_team_id from formation_teams formation
    order by (
      select count(*) from public.tournament_participants member
      where member.team_id=formation.team_id and member.team_role in ('starter','substitute')
    ),formation.ord limit 1;
    perform private.assert_membership_assignment(p_tournament_id,v_agent.user_id,'starter',v_agent.position,v_team_id);
    update public.tournament_participants
    set team_id=v_team_id,is_free_agent=false,team_role='starter'
    where id=v_agent.id and is_free_agent and team_id is null;
    if not found then raise exception 'FAWZ_CONFLICT' using errcode='40001'; end if;
    v_assigned:=v_assigned+1;
  end loop;
  if v_assigned<>v_eligible
     or exists(
       select 1 from formation_teams formation
       where (select count(*) from public.tournament_participants participant
              where participant.team_id=formation.team_id
                and participant.team_role in ('starter','substitute'))<>v_players_per_team
          or exists(select 1 from public.tournament_participants participant
                    where participant.team_id=formation.team_id
                      and participant.team_role in ('coach','manager'))
     )
     or exists(
       select 1 from public.tournament_participants participant
       where participant.tournament_id=p_tournament_id
         and participant.is_free_agent
         and participant.team_id is null
     ) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
  update public.tournaments set version=version+1 where id=p_tournament_id;
  return jsonb_build_object('teams_created',v_team_count,'players_assigned',v_assigned);
end;
$$;

create or replace function public.get_registration_state(p_tournament_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams;
  v_gender text; v_mode text; v_blockers text[]:='{}'; v_actions text[]:='{}'; v_pending boolean; v_pending_role text;
  v_is_captain boolean:=false; v_same_division boolean:=false; v_release_open boolean:=true; v_has_successor boolean:=false;
begin
  v_actor:=private.require_active_user();
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select gender into v_gender from public.profiles where id=v_actor;
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor;
  if v_p.team_id is not null then
    select * into v_team from public.tournament_teams where id=v_p.team_id;
    v_is_captain:=coalesce(
      v_team.captain_user_id=v_actor and v_p.team_role in ('starter','substitute'),
      false
    );
    v_has_successor:=exists(
      select 1 from public.tournament_participants successor
      join public.profiles profile on profile.id=successor.user_id and profile.activated_at is not null
      where successor.tournament_id=p_tournament_id
        and successor.team_id=v_p.team_id
        and successor.user_id<>v_actor
        and successor.team_role in ('starter','substitute')
    );
  end if;
  v_mode:=case when v_p.id is null then null when v_p.is_free_agent then 'free_agent' when v_team.entry_kind='individual' then 'individual' else 'team' end;
  select requested_role into v_pending_role
  from public.team_invites
  where tournament_id=p_tournament_id and player_id=v_actor and status='pending'
  order by created_at desc limit 1;
  v_pending:=found;

  if exists(select 1 from private.release_maintenance_state where singleton and active) then
    v_blockers:=array_append(v_blockers,'RELEASE_MAINTENANCE'); v_release_open:=false;
  end if;
  if v_t.status<>'upcoming' or not v_t.registration_open then v_blockers:=array_append(v_blockers,'REGISTRATION_CLOSED'); end if;
  if v_t.registration_deadline is not null and now()>v_t.registration_deadline then v_blockers:=array_append(v_blockers,'DEADLINE_PASSED'); end if;
  if v_t.roster_locked then v_blockers:=array_append(v_blockers,'ROSTER_LOCKED'); end if;
  if v_gender is null then v_blockers:=array_append(v_blockers,'GENDER_REQUIRED');
  elsif v_gender<>v_t.gender_division then v_blockers:=array_append(v_blockers,'DIVISION_MISMATCH');
  else v_same_division:=true; end if;
  if v_t.rules_code='football_balanced_league_playoffs' and exists(
    select 1 from public.profiles profile where profile.id=v_actor
      and profile.project_start_date is not null
      and profile.project_start_date>current_date-interval '6 months'
  ) then v_blockers:=array_append(v_blockers,'NOT_ELIGIBLE'); end if;
  if v_t.rules_code='football_balanced_league_playoffs'
     and coalesce(v_pending_role,'') not in ('coach','manager')
     and coalesce(v_p.team_role,'') not in ('coach','manager')
     and not exists(
       select 1 from public.player_sport_profiles
       where user_id=v_actor and sport_id=v_t.sport_id and nullif(btrim(position),'') is not null
     ) then v_blockers:=array_append(v_blockers,'SPORT_PROFILE_REQUIRED'); end if;

  -- Read-only market access follows division and policy, even after registration closes.
  if v_same_division and v_t.registration_policy='team_or_free_agent' then v_actions:=array_append(v_actions,'view_market'); end if;
  -- Declining an existing invitation is safe outside the registration window.
  if v_release_open and v_same_division and v_pending then v_actions:=array_append(v_actions,'decline_team_invite'); end if;
  -- Captain transfer has its own narrower lifecycle and successor preconditions.
  if v_release_open and v_same_division and v_is_captain and v_has_successor and v_t.status='upcoming' and not v_t.roster_locked then
    v_actions:=array_append(v_actions,'transfer_captain');
  end if;
  if v_release_open and v_same_division and v_is_captain and v_t.status='upcoming'
     and v_t.registration_open and not v_t.roster_locked then
    v_actions:=array_append(v_actions,'manage_roster');
  end if;
  if cardinality(v_blockers)=0 then
    if v_pending then v_actions:=array_append(v_actions,'accept_team_invite'); end if;
    if v_p.id is null then
      if v_t.registration_policy='team_only' then v_actions:=array_append(v_actions,'create_team');
      elsif v_t.registration_policy='team_or_free_agent' then v_actions:=v_actions||array['create_team','join_free_agent'];
      else v_actions:=array_append(v_actions,'register_individual'); end if;
    elsif v_mode='free_agent' then
      v_actions:=v_actions||array['create_team','withdraw'];
    elsif v_mode='individual' then v_actions:=array_append(v_actions,'withdraw');
    else
      if not v_is_captain then v_actions:=array_append(v_actions,'leave_team');
      elsif not v_has_successor and not exists(
        select 1 from public.tournament_matches match
        where match.tournament_id=p_tournament_id and (match.participant_a_id=v_p.team_id or match.participant_b_id=v_p.team_id)
      ) then v_actions:=array_append(v_actions,'withdraw'); end if;
    end if;
  end if;
  return jsonb_build_object(
    'registered',v_p.id is not null,'participant_id',v_p.id,'mode',v_mode,'team_id',v_p.team_id,
    'gender_division',v_t.gender_division,'registration_policy',v_t.registration_policy,
    'eligible',cardinality(v_blockers)=0,'allowed_actions',to_jsonb(v_actions),
    'blocking_codes',to_jsonb(v_blockers),'primary_blocking_code',v_blockers[1]
  );
end;
$$;

create or replace function public.get_tournament_readiness(p_tournament_id uuid)
returns table(code text,severity text,entity_type text,entity_id uuid,details jsonb)
language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_team record; v_total integer; v_players integer; v_coaches integer; v_managers integer;
begin
  perform private.require_admin(); select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.registration_open then return query select 'REGISTRATION_STILL_OPEN','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  if not v_t.roster_locked then return query select 'ROSTERS_NOT_LOCKED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  if not exists(select 1 from public.tournament_teams where tournament_id=p_tournament_id) then return query select 'NO_ENTRANTS','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  for v_team in select team.id from public.tournament_teams team where team.tournament_id=p_tournament_id loop
    if v_t.rules_code='football_balanced_league_playoffs' then
      select count(*),
             count(*) filter(where participant.team_role in ('starter','substitute')),
             count(*) filter(where participant.team_role='coach'),
             count(*) filter(where participant.team_role='manager')
      into v_total,v_players,v_coaches,v_managers
      from public.tournament_participants participant
      where participant.team_id=v_team.id;
      if v_total<>16 or v_players<>14 or v_coaches<>1 or v_managers<>1 then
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
    begin perform private.assert_roster_ready(v_team.id);
    exception when others then return query select 'INVALID_ROSTER','blocker','team',v_team.id,jsonb_build_object('reason',sqlerrm); end;
  end loop;
  if v_t.rules_code='football_balanced_league_playoffs' and (
    (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)<>18
    or exists(select 1 from public.tournament_teams where tournament_id=p_tournament_id and (pot is null or not is_locked))
  ) then return query select 'FOOTBALL_DRAW_NOT_READY','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  if not exists(select 1 from public.fixture_draws where tournament_id=p_tournament_id and status='published')
     and not (v_t.fixtures_published_at is not null and exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id))
  then return query select 'FIXTURES_NOT_PUBLISHED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  return query select 'FIXTURE_LOGISTICS_MISSING','blocker','match',match.id,jsonb_build_object('status',match.status)
    from public.tournament_matches match
    where match.tournament_id=p_tournament_id and match.status in ('draft','scheduled')
      and (match.scheduled_at is null or nullif(btrim(match.venue),'') is null);
  if exists(select 1 from public.tournament_tiebreak_resolutions resolution where resolution.tournament_id=p_tournament_id and resolution.superseded_at is null and cardinality(resolution.ordered_team_ids)<2)
  then return query select 'TIEBREAK_UNRESOLVED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
end;
$$;

create or replace function public.admin_publish_match_lineup(
  p_match_id uuid,p_team_id uuid,p_expected_version bigint,p_entries jsonb
)
returns public.match_lineup_publications
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_match public.tournament_matches; v_team public.tournament_teams; v_tournament public.tournaments;
  v_header public.match_lineup_publications; v_entry jsonb; v_unknown boolean; v_entry_role text;
  v_participant public.tournament_participants; v_seen uuid[]:=array[]::uuid[]; v_starter_count integer:=0;
begin
  v_actor:=private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.status in ('live','completed') then raise exception 'FAWZ_LINEUP_LOCKED' using errcode='55000'; end if;
  if p_team_id is null or (
    p_team_id is distinct from v_match.participant_a_id
    and p_team_id is distinct from v_match.participant_b_id
  ) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
  select * into v_team from public.tournament_teams where id=p_team_id and tournament_id=v_match.tournament_id;
  if not found or jsonb_typeof(p_entries)<>'array' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select * into v_tournament from public.tournaments where id=v_match.tournament_id;
  select * into v_header from public.match_lineup_publications where match_id=p_match_id and team_id=p_team_id for update;
  if found then
    if v_header.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
    update public.match_lineup_publications set published_at=now(),published_by=v_actor,version=version+1
    where id=v_header.id returning * into v_header;
  else
    if p_expected_version<>0 then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
    insert into public.match_lineup_publications(match_id,tournament_id,team_id,published_by,version)
    values(p_match_id,v_match.tournament_id,p_team_id,v_actor,1) returning * into v_header;
  end if;
  delete from public.match_lineups where match_id=p_match_id and team_id=p_team_id;
  for v_entry in select value from jsonb_array_elements(p_entries)
  loop
    select exists(select 1 from jsonb_object_keys(v_entry) key where key not in ('participant_id','role','position','shirt_number')) into v_unknown;
    if v_unknown then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    if (v_entry->>'participant_id')::uuid=any(v_seen) then raise exception 'FAWZ_CONFLICT' using errcode='23505'; end if;
    select * into v_participant from public.tournament_participants
    where id=(v_entry->>'participant_id')::uuid and tournament_id=v_match.tournament_id and team_id=p_team_id;
    if not found then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
    if v_participant.team_role is null or v_participant.team_role not in ('starter','substitute') then
      raise exception 'FAWZ_LINEUP_ROLE_NOT_PLAYING' using errcode='23514';
    end if;
    v_entry_role:=v_entry->>'role';
    if v_entry_role is null or v_entry_role not in ('starter','substitute') then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    v_seen:=array_append(v_seen,v_participant.id);
    if v_entry_role='starter' then v_starter_count:=v_starter_count+1; end if;
    insert into public.match_lineups(match_id,tournament_id,team_id,participant_id,lineup_role,is_captain,position,shirt_number)
    values(p_match_id,v_match.tournament_id,p_team_id,v_participant.id,v_entry_role,v_participant.user_id=v_team.captain_user_id,
      nullif(btrim(v_entry->>'position'),''),nullif(v_entry->>'shirt_number','')::integer);
  end loop;
  if v_starter_count<>v_tournament.team_size then
    raise exception 'FAWZ_LINEUP_STARTER_COUNT' using errcode='23514';
  end if;
  return v_header;
end;
$$;

alter table public.match_lineups drop constraint if exists match_lineups_lineup_role_check;
alter table public.match_lineups add constraint match_lineups_lineup_role_check
  check (lineup_role in ('starter','substitute'));

create or replace function public.admin_upsert_match_event(
  p_match_id uuid,p_expected_version bigint,p_event_id uuid,p_event jsonb
)
returns public.match_events
language plpgsql security definer set search_path=''
as $$
declare v_match public.tournament_matches; v_event public.match_events; v_team uuid; v_user uuid; v_minute integer; v_unknown boolean;
  v_participant_role text;
begin
  perform private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_match.status not in ('scheduled','live') or jsonb_typeof(p_event)<>'object' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  select exists(select 1 from jsonb_object_keys(p_event) key where key not in ('event_type','minute','team_id','user_id','note')) into v_unknown;
  if v_unknown or nullif(btrim(p_event->>'event_type'),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if p_event ? 'minute' then
    if jsonb_typeof(p_event->'minute')<>'number' or (p_event->>'minute')::numeric<>trunc((p_event->>'minute')::numeric) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    v_minute:=(p_event->>'minute')::integer;
    if v_minute not between 0 and 1000 then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  end if;
  v_team:=nullif(p_event->>'team_id','')::uuid; v_user:=nullif(p_event->>'user_id','')::uuid;
  if v_team is not null
     and v_team is distinct from v_match.participant_a_id
     and v_team is distinct from v_match.participant_b_id then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503';
  end if;
  if v_user is not null then
    if v_team is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
    select participant.team_role into v_participant_role
    from public.tournament_participants participant
    where participant.tournament_id=v_match.tournament_id
      and participant.team_id=v_team
      and participant.user_id=v_user;
    if not found then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
    if v_participant_role is null or v_participant_role not in ('starter','substitute') then
      raise exception 'FAWZ_LINEUP_ROLE_NOT_PLAYING' using errcode='23514';
    end if;
  end if;
  if p_event_id is null then
    insert into public.match_events(match_id,minute,team_id,user_id,event_type,note)
    values(v_match.id,v_minute,v_team,v_user,btrim(p_event->>'event_type'),nullif(btrim(p_event->>'note'),'')) returning * into v_event;
  else
    update public.match_events set minute=v_minute,team_id=v_team,user_id=v_user,event_type=btrim(p_event->>'event_type'),note=nullif(btrim(p_event->>'note'),'')
    where id=p_event_id and match_id=v_match.id returning * into v_event;
    if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  end if;
  update public.tournament_matches set version=version+1 where id=v_match.id;
  return v_event;
end;
$$;

create or replace function public.transfer_team_captain(
  p_team_id uuid,p_new_captain_user_id uuid,p_expected_team_version bigint
)
returns public.tournament_teams language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_team public.tournament_teams; v_t public.tournaments; v_tournament_id uuid;
begin
  perform private.assert_release_writes_available(); v_actor:=private.require_active_user();
  select tournament_id into v_tournament_id from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.lock_tournament(v_tournament_id);
  select * into v_team from public.tournament_teams where id=p_team_id and tournament_id=v_tournament_id for update;
  if not found then raise exception 'FAWZ_CONFLICT' using errcode='40001'; end if;
  select * into v_t from public.tournaments where id=v_tournament_id;
  if v_team.captain_user_id<>v_actor and not public.has_role(v_actor,'admin'::public.app_role) then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  if v_team.version<>p_expected_team_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' or v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  perform private.assert_tournament_gender_eligibility(v_team.tournament_id,p_new_captain_user_id);
  if not exists(
    select 1 from public.tournament_participants participant
    where participant.tournament_id=v_team.tournament_id
      and participant.team_id=p_team_id
      and participant.user_id=p_new_captain_user_id
      and participant.team_role in ('starter','substitute')
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  update public.tournament_teams set captain_user_id=p_new_captain_user_id,version=version+1 where id=p_team_id returning * into v_team;
  return v_team;
end;
$$;
