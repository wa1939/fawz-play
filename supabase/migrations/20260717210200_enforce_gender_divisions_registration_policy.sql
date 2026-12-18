-- Stage B: final gender-division and registration-policy enforcement.
-- Production reaches this migration only after the reviewed Stage-A split.

do $$
declare tournament_count integer; dependent_count bigint; split_count integer;
begin
  if exists (select 1 from public.profiles where gender is null or gender not in ('male','female'))
     or exists (select 1 from public.invited_guests where gender is null or gender not in ('male','female')) then
    raise exception 'gender enforcement: athlete roster contains null or invalid gender';
  end if;
  select count(*) into tournament_count from public.tournaments;
  select count(*) into split_count from private.gender_division_split_audit;
  select
    (select count(*) from public.tournament_teams) +
    (select count(*) from public.tournament_participants) +
    (select count(*) from public.team_invites) +
    (select count(*) from public.tournament_matches) +
    (select count(*) from public.tournament_results) +
    (select count(*) from public.match_result_history) +
    (select count(*) from public.match_lineups) +
    (select count(*) from public.fixture_draws) +
    (select count(*) from public.tournament_rankings) +
    (select count(*) from public.tournament_awards)
  into dependent_count;

  if tournament_count=0 then
    if dependent_count<>0 or split_count<>0 then
      raise exception 'gender enforcement: pristine schema has dependent or audit rows';
    end if;
  elsif tournament_count=14 then
    if split_count<>7
       or (select count(*) from public.tournaments where season_year=2026)<>14
       or exists (select 1 from public.tournaments where gender_division is null or registration_policy is null or season_year is null)
       or exists (
         select sport_id from public.tournaments where season_year=2026
         group by sport_id having count(*)<>2 or count(distinct gender_division)<>2
       ) then
      raise exception 'gender enforcement: completed 14-row split audit is invalid';
    end if;
  else
    raise exception 'gender enforcement: nonzero tournament state without completed split';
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
    raise exception 'gender enforcement: roster division mismatch exists';
  end if;
end;
$$;

create or replace function private.assert_release_writes_available()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if exists(select 1 from private.release_maintenance_state where singleton and active) then
    raise exception 'FAWZ_RELEASE_MAINTENANCE' using errcode='55000';
  end if;
end;
$$;
revoke all on function private.assert_release_writes_available() from public,anon,authenticated,service_role;

create or replace function private.assert_tournament_gender_eligibility(p_tournament_id uuid,p_user_id uuid)
returns public.tournaments language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_gender text;
begin
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select gender into v_gender from public.profiles where id=p_user_id and activated_at is not null;
  if v_gender is null then raise exception 'FAWZ_GENDER_REQUIRED' using errcode='23514'; end if;
  if v_gender is distinct from v_t.gender_division then raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501'; end if;
  return v_t;
end;
$$;
revoke all on function private.assert_tournament_gender_eligibility(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.admin_preview_free_agent_formation(
  p_tournament_id uuid,p_captain_user_ids uuid[]
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_rule private.sport_registration_rules; v_eligible integer; v_teams integer;
begin
  perform private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.registration_policy<>'team_or_free_agent' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  select * into v_rule from private.sport_registration_rules where sport_id=v_t.sport_id;
  v_eligible:=(select count(*) from public.tournament_participants where tournament_id=p_tournament_id and is_free_agent and team_id is null);
  v_teams:=coalesce(cardinality(p_captain_user_ids),0);
  return jsonb_build_object(
    'eligible_players',v_eligible,'team_count',v_teams,
    'squad_min',v_rule.squad_min,'squad_max',v_rule.squad_max,
    'valid',v_teams>0 and v_teams*v_rule.squad_min<=v_eligible and v_eligible<=v_teams*v_rule.squad_max,
    'remainder',case when v_teams=0 then v_eligible else v_eligible % v_teams end
  );
end;
$$;

create or replace function public.admin_form_free_agent_teams(
  p_tournament_id uuid,p_expected_version bigint,p_captain_user_ids uuid[],p_random_seed text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_rule private.sport_registration_rules; v_eligible integer; v_team_count integer;
  v_captain uuid; v_team_id uuid; v_agent record; v_assigned integer:=0; v_index integer:=0;
begin
  perform private.assert_release_writes_available(); perform private.require_admin();
  if nullif(btrim(p_random_seed),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.registration_policy<>'team_or_free_agent' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  if v_t.status<>'upcoming' or v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  select * into v_rule from private.sport_registration_rules where sport_id=v_t.sport_id;
  v_team_count:=coalesce(cardinality(p_captain_user_ids),0);
  if v_team_count=0 or (select count(distinct id) from unnest(p_captain_user_ids) id)<>v_team_count then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  perform 1 from public.tournament_participants where tournament_id=p_tournament_id order by id for update;
  v_eligible:=(select count(*) from public.tournament_participants where tournament_id=p_tournament_id and is_free_agent and team_id is null);
  if not (v_team_count*v_rule.squad_min<=v_eligible and v_eligible<=v_team_count*v_rule.squad_max) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  if v_t.max_teams is not null and (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)+v_team_count>v_t.max_teams then raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514'; end if;
  if exists(
    select 1 from unnest(p_captain_user_ids) captain_id
    where not exists(select 1 from public.tournament_participants p where p.tournament_id=p_tournament_id and p.user_id=captain_id and p.is_free_agent and p.team_id is null)
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;

  create temporary table if not exists formation_teams(ord integer primary key,team_id uuid not null,captain_id uuid not null) on commit drop;
  truncate formation_teams;
  foreach v_captain in array p_captain_user_ids loop
    v_index:=v_index+1;
    insert into public.tournament_teams(tournament_id,name,captain_user_id,entry_kind,is_locked,version)
    values(p_tournament_id,'Team '||v_index,v_captain,'team',false,1) returning id into v_team_id;
    insert into formation_teams values(v_index,v_team_id,v_captain);
    update public.tournament_participants set team_id=v_team_id,is_free_agent=false,team_role='starter' where tournament_id=p_tournament_id and user_id=v_captain and team_id is null;
    v_assigned:=v_assigned+1;
  end loop;
  for v_agent in
    select p.* from public.tournament_participants p
    where p.tournament_id=p_tournament_id and p.is_free_agent and p.team_id is null
    order by encode(extensions.digest(p_random_seed||':'||p.id::text,'sha256'),'hex'),p.id
  loop
    select ft.team_id into v_team_id from formation_teams ft
    order by (select count(*) from public.tournament_participants member where member.team_id=ft.team_id),ft.ord limit 1;
    perform private.assert_membership_assignment(p_tournament_id,v_agent.user_id,'starter',v_agent.position,v_team_id);
    update public.tournament_participants set team_id=v_team_id,is_free_agent=false,team_role='starter' where id=v_agent.id and team_id is null;
    v_assigned:=v_assigned+1;
  end loop;
  if exists(select 1 from formation_teams ft where (select count(*) from public.tournament_participants p where p.team_id=ft.team_id)<>v_rule.team_size) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  update public.tournaments set version=version+1 where id=p_tournament_id;
  return jsonb_build_object('teams_created',v_team_count,'players_assigned',v_assigned);
end;
$$;

create or replace function public.get_registration_state(p_tournament_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams;
  v_gender text; v_mode text; v_blockers text[]:='{}'; v_actions text[]:='{}'; v_pending boolean; v_is_captain boolean:=false;
  v_same_division boolean:=false; v_release_open boolean:=true; v_has_successor boolean:=false;
begin
  v_actor:=private.require_active_user();
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select gender into v_gender from public.profiles where id=v_actor;
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor;
  if v_p.team_id is not null then
    select * into v_team from public.tournament_teams where id=v_p.team_id;
    v_is_captain:=v_team.captain_user_id=v_actor;
    v_has_successor:=exists(
      select 1 from public.tournament_participants successor
      join public.profiles profile on profile.id=successor.user_id and profile.activated_at is not null
      where successor.tournament_id=p_tournament_id and successor.team_id=v_p.team_id and successor.user_id<>v_actor
    );
  end if;
  v_mode:=case when v_p.id is null then null when v_p.is_free_agent then 'free_agent' when v_team.entry_kind='individual' then 'individual' else 'team' end;
  v_pending:=exists(select 1 from public.team_invites where tournament_id=p_tournament_id and player_id=v_actor and status='pending');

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
  if v_t.rules_code='football_balanced_league_playoffs' and not exists(
    select 1 from public.player_sport_profiles where user_id=v_actor and sport_id=v_t.sport_id and nullif(btrim(position),'') is not null
  ) then v_blockers:=array_append(v_blockers,'SPORT_PROFILE_REQUIRED'); end if;

  -- Read-only market access follows division and policy, even after registration closes.
  if v_same_division and v_t.registration_policy='team_or_free_agent' then v_actions:=array_append(v_actions,'view_market'); end if;
  -- Declining an existing invitation is safe outside the registration window.
  if v_release_open and v_same_division and v_pending then v_actions:=array_append(v_actions,'decline_team_invite'); end if;
  -- Captain transfer has its own narrower lifecycle and successor preconditions.
  if v_release_open and v_same_division and v_is_captain and v_has_successor and v_t.status='upcoming' and not v_t.roster_locked then
    v_actions:=array_append(v_actions,'transfer_captain');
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

create or replace function public.get_free_agent_marketplace(p_tournament_id uuid)
returns table(participant_id uuid,user_id uuid,full_name_ar text,full_name_en text,avatar_url text,"position" text,secondary_position text,
  skill_level integer,years_playing integer,preferred_side text,availability text[],bio text,endorsement_count integer,pending_invite_status text)
language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments;
begin
  v_actor:=private.require_active_user(); select * into v_t from private.assert_tournament_gender_eligibility(p_tournament_id,v_actor);
  if v_t.registration_policy<>'team_or_free_agent' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='42501'; end if;
  return query
  select p.id,p.user_id,pr.full_name_ar,pr.full_name_en,pr.avatar_url,sp.position,sp.secondary_position,sp.skill_level::integer,
    sp.years_playing::integer,sp.preferred_side,sp.availability,sp.bio,
    (select count(*)::integer from public.player_endorsements e where e.player_id=p.user_id and e.sport_id=v_t.sport_id),
    (select i.status from public.team_invites i where i.tournament_id=p_tournament_id and i.player_id=p.user_id and i.invited_by=v_actor and i.status='pending' order by i.created_at desc limit 1)
  from public.tournament_participants p
  join public.profiles pr on pr.id=p.user_id
  left join public.player_sport_profiles sp on sp.user_id=p.user_id and sp.sport_id=v_t.sport_id
  where p.tournament_id=p_tournament_id and p.is_free_agent and p.team_id is null and pr.activated_at is not null
  order by coalesce(pr.full_name_en,pr.full_name_ar),p.id;
end;
$$;

create or replace function public.get_team_candidates(
  p_team_id uuid,p_search text,p_after_user_id uuid,p_page_size integer
)
returns table(
  user_id uuid,full_name_ar text,full_name_en text,avatar_url text,
  "position" text,secondary_position text,is_registered boolean,pending_invite boolean
)
language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid; v_team public.tournament_teams; v_t public.tournaments; v_limit integer; v_search text;
begin
  perform private.assert_release_writes_available();
  v_actor:=private.require_active_user();
  select * into v_team from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from public.tournaments where id=v_team.tournament_id;
  if v_team.captain_user_id<>v_actor and not public.has_role(v_actor,'admin'::public.app_role) then
    raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501';
  end if;
  if v_t.status<>'upcoming' or not v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if v_t.registration_deadline is not null and now()>v_t.registration_deadline then raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000'; end if;
  if v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  if v_t.registration_policy='individual' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='42501'; end if;
  v_limit:=least(greatest(coalesce(p_page_size,20),1),50);
  v_search:=nullif(lower(btrim(coalesce(p_search,''))),'');
  return query
  select profile.id,profile.full_name_ar,profile.full_name_en,profile.avatar_url,
    sport_profile.position,sport_profile.secondary_position,
    participant.id is not null,
    exists(select 1 from public.team_invites invite where invite.team_id=p_team_id and invite.player_id=profile.id and invite.status='pending')
  from public.profiles profile
  left join public.tournament_participants participant
    on participant.tournament_id=v_team.tournament_id and participant.user_id=profile.id
  left join public.player_sport_profiles sport_profile
    on sport_profile.user_id=profile.id and sport_profile.sport_id=v_t.sport_id
  where profile.activated_at is not null
    and profile.gender=v_t.gender_division
    and profile.id<>v_actor
    and (participant.id is null or participant.team_id is null)
    and (p_after_user_id is null or profile.id>p_after_user_id)
    and (v_search is null or lower(coalesce(profile.full_name_ar,'')||' '||coalesce(profile.full_name_en,'')) like '%'||v_search||'%')
    and (
      not exists(select 1 from public.team_invites other where other.tournament_id=v_team.tournament_id and other.player_id=profile.id and other.status='pending')
      or exists(select 1 from public.team_invites own where own.team_id=p_team_id and own.player_id=profile.id and own.status='pending')
    )
  order by profile.id
  limit v_limit;
end;
$$;

-- Command-owned structural writes remain unavailable as direct table DML.
revoke insert,update,delete on public.tournament_participants from authenticated;
revoke insert,update,delete on public.tournament_teams from authenticated;
revoke insert,update,delete on public.team_invites from authenticated;

-- Define the shared guards before replacing public commands so PostgreSQL can
-- validate every function body during migration application.
create or replace function private.assert_release_writes_available()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if exists(select 1 from private.release_maintenance_state where singleton and active) then
    raise exception 'FAWZ_RELEASE_MAINTENANCE' using errcode='55000';
  end if;
end;
$$;
revoke all on function private.assert_release_writes_available() from public,anon,authenticated,service_role;

create or replace function private.assert_tournament_gender_eligibility(
  p_tournament_id uuid,p_user_id uuid
)
returns public.tournaments language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_gender text;
begin
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select gender into v_gender from public.profiles where id=p_user_id and activated_at is not null;
  if v_gender is null then raise exception 'FAWZ_GENDER_REQUIRED' using errcode='23514'; end if;
  if v_gender is distinct from v_t.gender_division then raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501'; end if;
  return v_t;
end;
$$;
revoke all on function private.assert_tournament_gender_eligibility(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.register_for_tournament(p_tournament_id uuid,p_registration_mode text)
returns public.tournament_participants language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams; v_position text; v_team_count integer;
begin
  v_actor:=private.require_active_user();
  select * into v_t from private.assert_player_mutation(p_tournament_id,p_registration_mode);
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor for update;
  if found then return v_p; end if;
  select sp.position into v_position from public.player_sport_profiles sp where sp.user_id=v_actor and sp.sport_id=v_t.sport_id limit 1;
  if p_registration_mode='individual' then
    select count(*) into v_team_count from public.tournament_teams where tournament_id=p_tournament_id;
    if v_t.max_teams is not null and v_team_count>=v_t.max_teams then raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514'; end if;
    perform private.assert_membership_assignment(p_tournament_id,v_actor,'starter',v_position,null);
    insert into public.tournament_teams(tournament_id,name,captain_user_id,entry_kind,is_locked,version)
    values(p_tournament_id,coalesce((select nullif(coalesce(p.full_name_en,p.full_name_ar),'') from public.profiles p where p.id=v_actor),'Individual entry'),v_actor,'individual',false,1)
    returning * into v_team;
    insert into public.tournament_participants(tournament_id,user_id,team_id,is_free_agent,team_role,position)
    values(p_tournament_id,v_actor,v_team.id,false,'starter',v_position) returning * into v_p;
  elsif p_registration_mode='free_agent' then
    if v_t.max_teams is not null and (
      select count(*) from public.tournament_participants where tournament_id=p_tournament_id
    )>=v_t.max_teams*private.team_capacity(p_tournament_id) then raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514'; end if;
    insert into public.tournament_participants(tournament_id,user_id,is_free_agent,position)
    values(p_tournament_id,v_actor,true,v_position) returning * into v_p;
  else
    raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023';
  end if;
  return v_p;
end;
$$;

create or replace function public.create_team(p_tournament_id uuid,p_team jsonb)
returns public.tournament_teams language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams; v_unknown boolean; v_role text; v_position text;
begin
  v_actor:=private.require_active_user(); select * into v_t from private.assert_player_mutation(p_tournament_id,'team');
  if jsonb_typeof(p_team)<>'object' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select exists(select 1 from jsonb_object_keys(p_team) k where k not in ('name','crest_url','club_code','role','position')) into v_unknown;
  if v_unknown or nullif(btrim(p_team->>'name'),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor for update;
  if found and v_p.team_id is not null then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  if v_t.max_teams is not null and (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)>=v_t.max_teams then raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514'; end if;
  v_role:=coalesce(nullif(p_team->>'role',''),'starter'); v_position:=nullif(btrim(p_team->>'position'),'');
  if v_t.rules_code<>'football_balanced_league_playoffs' and v_role<>'starter' then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  perform private.assert_membership_assignment(p_tournament_id,v_actor,v_role,v_position,null);
  insert into public.tournament_teams(tournament_id,name,crest_url,club_code,captain_user_id,entry_kind,is_locked,version)
  values(p_tournament_id,btrim(p_team->>'name'),nullif(btrim(p_team->>'crest_url'),''),nullif(btrim(p_team->>'club_code'),''),v_actor,'team',false,1)
  returning * into v_team;
  if v_p.id is null then
    insert into public.tournament_participants(tournament_id,user_id,team_id,is_free_agent,team_role,position)
    values(p_tournament_id,v_actor,v_team.id,false,v_role,v_position);
  else
    update public.tournament_participants set team_id=v_team.id,is_free_agent=false,team_role=v_role,position=v_position where id=v_p.id;
  end if;
  return v_team;
end;
$$;

create or replace function public.unregister_from_tournament(p_tournament_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams;
begin
  v_actor:=private.require_active_user(); select * into v_t from private.assert_player_mutation(p_tournament_id,null);
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor for update;
  if not found then return; end if;
  if v_p.team_id is not null then
    select * into v_team from public.tournament_teams where id=v_p.team_id for update;
    if v_team.captain_user_id=v_actor then
      if exists(select 1 from public.tournament_participants where team_id=v_team.id and id<>v_p.id)
         or exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id and (participant_a_id=v_team.id or participant_b_id=v_team.id)) then
        raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='55000';
      end if;
      delete from public.team_invites where team_id=v_team.id and status='pending';
      delete from public.tournament_participants where id=v_p.id;
      delete from public.tournament_teams where id=v_team.id;
      return;
    end if;
  end if;
  delete from public.team_invites where tournament_id=p_tournament_id and player_id=v_actor and status='pending';
  delete from public.tournament_participants where id=v_p.id;
end;
$$;

create or replace function public.send_team_invite(
  p_team_id uuid,p_expected_team_version bigint,p_invitee_user_id uuid,p_requested_role text,p_requested_position text,p_message text
)
returns public.team_invites language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_team public.tournament_teams; v_t public.tournaments; v_p public.tournament_participants; v_invite public.team_invites;
begin
  v_actor:=private.require_active_user(); select * into v_team from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from private.assert_player_mutation(v_team.tournament_id,'invite');
  select * into v_team from public.tournament_teams where id=p_team_id for update;
  if v_team.captain_user_id<>v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  if v_team.version<>p_expected_team_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if p_invitee_user_id=v_actor then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  perform private.assert_tournament_gender_eligibility(v_team.tournament_id,p_invitee_user_id);
  select * into v_p from public.tournament_participants where tournament_id=v_team.tournament_id and user_id=p_invitee_user_id for update;
  if found and v_p.team_id is not null then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  perform private.assert_membership_assignment(v_team.tournament_id,p_invitee_user_id,p_requested_role,nullif(btrim(p_requested_position),''),v_team.id);
  insert into public.team_invites(tournament_id,team_id,player_id,invited_by,requested_role,requested_position,message,status)
  values(v_team.tournament_id,v_team.id,p_invitee_user_id,v_actor,p_requested_role,nullif(btrim(p_requested_position),''),nullif(btrim(p_message),''),'pending') returning * into v_invite;
  return v_invite;
exception when unique_violation then raise exception 'FAWZ_CONFLICT' using errcode='23505';
end;
$$;

create or replace function public.accept_team_invite(p_invite_id uuid)
returns public.tournament_participants language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_invite public.team_invites; v_t public.tournaments; v_team public.tournament_teams; v_p public.tournament_participants; v_rows integer;
begin
  v_actor:=private.require_active_user(); select * into v_invite from public.team_invites where id=p_invite_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from private.assert_player_mutation(v_invite.tournament_id,'invite');
  perform private.assert_tournament_gender_eligibility(v_invite.tournament_id,v_actor);
  select * into v_invite from public.team_invites where id=p_invite_id for update;
  if v_invite.player_id<>v_actor then raise exception 'FAWZ_FORBIDDEN' using errcode='42501'; end if;
  if v_invite.status<>'pending' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  select * into v_team from public.tournament_teams where id=v_invite.team_id for update;
  select * into v_p from public.tournament_participants where tournament_id=v_invite.tournament_id and user_id=v_actor for update;
  if found and v_p.team_id is not null then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  perform private.assert_membership_assignment(v_invite.tournament_id,v_actor,v_invite.requested_role,v_invite.requested_position,v_team.id);
  if v_p.id is null then
    insert into public.tournament_participants(tournament_id,user_id,team_id,is_free_agent,team_role,position)
    values(v_invite.tournament_id,v_actor,v_team.id,false,v_invite.requested_role,v_invite.requested_position) returning * into v_p;
  else
    update public.tournament_participants set team_id=v_team.id,is_free_agent=false,team_role=v_invite.requested_role,position=v_invite.requested_position where id=v_p.id returning * into v_p;
  end if;
  update public.team_invites set status='accepted',responded_at=now() where id=p_invite_id and status='pending';
  get diagnostics v_rows=row_count; if v_rows<>1 then raise exception 'FAWZ_CONFLICT' using errcode='40001'; end if;
  update public.team_invites set status='cancelled',responded_at=now(),response_reason='claimed_by_another_team'
    where tournament_id=v_invite.tournament_id and player_id=v_actor and status='pending' and id<>p_invite_id;
  update public.tournament_teams set version=version+1 where id=v_team.id;
  return v_p;
end;
$$;

create or replace function public.decline_team_invite(p_invite_id uuid,p_reason text)
returns public.team_invites language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_i public.team_invites; v_t public.tournaments; v_rows integer;
begin
  perform private.assert_release_writes_available(); v_actor:=private.require_active_user();
  select * into v_i from public.team_invites where id=p_invite_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.assert_tournament_gender_eligibility(v_i.tournament_id,v_actor);
  if nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  update public.team_invites set status='declined',responded_at=now(),response_reason=btrim(p_reason)
    where id=p_invite_id and player_id=v_actor and status='pending' returning * into v_i;
  get diagnostics v_rows=row_count; if v_rows<>1 then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  return v_i;
end;
$$;

create or replace function public.leave_tournament_team(p_tournament_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams;
begin
  v_actor:=private.require_active_user(); select * into v_t from private.assert_player_mutation(p_tournament_id,null);
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor for update;
  if not found or v_p.team_id is null then return; end if;
  select * into v_team from public.tournament_teams where id=v_p.team_id for update;
  if v_team.captain_user_id=v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='55000'; end if;
  if v_t.registration_policy='team_only' then
    delete from public.team_invites where tournament_id=p_tournament_id and player_id=v_actor and status='pending';
    delete from public.tournament_participants where id=v_p.id;
  else
    update public.tournament_participants set team_id=null,is_free_agent=true,team_role=null where id=v_p.id;
  end if;
  update public.tournament_teams set version=version+1 where id=v_team.id;
end;
$$;

create or replace function public.captain_remove_team_member(p_team_id uuid,p_participant_id uuid,p_expected_team_version bigint)
returns void language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_team public.tournament_teams; v_t public.tournaments; v_p public.tournament_participants;
begin
  v_actor:=private.require_active_user(); select * into v_team from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from private.assert_player_mutation(v_team.tournament_id,null);
  select * into v_team from public.tournament_teams where id=p_team_id for update;
  if v_team.captain_user_id<>v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  if v_team.version<>p_expected_team_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  select * into v_p from public.tournament_participants where id=p_participant_id and tournament_id=v_team.tournament_id and team_id=p_team_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_p.user_id=v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='55000'; end if;
  if v_t.registration_policy='team_only' then
    delete from public.team_invites where tournament_id=v_t.id and player_id=v_p.user_id and status='pending';
    delete from public.tournament_participants where id=v_p.id;
  else
    update public.tournament_participants set team_id=null,is_free_agent=true,team_role=null where id=v_p.id;
  end if;
  update public.tournament_teams set version=version+1 where id=p_team_id;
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
  if not exists(select 1 from public.tournament_participants where tournament_id=v_team.tournament_id and team_id=p_team_id and user_id=p_new_captain_user_id) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  update public.tournament_teams set captain_user_id=p_new_captain_user_id,version=version+1 where id=p_team_id returning * into v_team;
  return v_team;
end;
$$;

alter table public.profiles alter column gender set not null;
alter table public.invited_guests alter column gender set not null;
alter table public.tournaments alter column gender_division set not null;
alter table public.tournaments alter column registration_policy set not null;
alter table public.tournaments alter column season_year set not null;

create unique index if not exists tournaments_sport_division_season_key
  on public.tournaments(sport_id,gender_division,season_year);

alter table public.tournaments drop constraint if exists tournaments_free_agent_policy_check;
alter table public.tournaments add constraint tournaments_free_agent_policy_check
  check (allow_free_agent = (registration_policy='team_or_free_agent'));

create or replace function private.assert_release_writes_available()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if exists(select 1 from private.release_maintenance_state where singleton and active) then
    raise exception 'FAWZ_RELEASE_MAINTENANCE' using errcode='55000';
  end if;
end;
$$;
revoke all on function private.assert_release_writes_available() from public,anon,authenticated,service_role;

create or replace function private.assert_tournament_gender_eligibility(
  p_tournament_id uuid,p_user_id uuid
)
returns public.tournaments language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_gender text;
begin
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select gender into v_gender from public.profiles where id=p_user_id and activated_at is not null;
  if v_gender is null then raise exception 'FAWZ_GENDER_REQUIRED' using errcode='23514'; end if;
  if v_gender is distinct from v_t.gender_division then
    raise exception 'FAWZ_DIVISION_MISMATCH' using errcode='42501';
  end if;
  return v_t;
end;
$$;
revoke all on function private.assert_tournament_gender_eligibility(uuid,uuid) from public,anon,authenticated,service_role;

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
  if v_rule.requires_sport_profile and not exists(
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

create or replace function private.team_capacity(p_tournament_id uuid)
returns integer language sql stable set search_path='' as $$
  select r.squad_max from public.tournaments t
  join private.sport_registration_rules r on r.sport_id=t.sport_id
  where t.id=p_tournament_id
$$;
revoke all on function private.team_capacity(uuid) from public,anon,authenticated,service_role;

create or replace function private.assert_membership_assignment(
  p_tournament_id uuid,p_user_id uuid,p_role text,p_position text,p_team_id uuid default null
)
returns void language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_rule private.sport_registration_rules; v_players integer; v_role_count integer;
begin
  select * into v_t from private.assert_tournament_gender_eligibility(p_tournament_id,p_user_id);
  select * into v_rule from private.sport_registration_rules where sport_id=v_t.sport_id;
  if p_role not in ('starter','substitute','coach','manager') then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='22023'; end if;
  if v_t.rules_code<>'football_balanced_league_playoffs'
     and p_role in ('starter','substitute') and p_role<>'starter' then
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
      into v_players,v_role_count from public.tournament_participants where team_id=p_team_id;
    if p_role in ('starter','substitute') and v_players>=v_rule.squad_max then raise exception 'FAWZ_TEAM_FULL' using errcode='23514'; end if;
    if p_role in ('coach','manager') and v_role_count>=1 then raise exception 'FAWZ_TEAM_FULL' using errcode='23514'; end if;
  end if;
end;
$$;

create or replace function public.admin_assign_free_agents(
  p_tournament_id uuid,p_expected_version bigint,p_random_seed text
)
returns integer language plpgsql security definer set search_path='' as $$
begin
  perform private.assert_release_writes_available(); perform private.require_admin();
  raise exception 'FAWZ_MODE_NOT_ALLOWED: use preview and confirmed team formation' using errcode='55000';
end;
$$;
revoke all on function private.assert_membership_assignment(uuid,uuid,text,text,uuid) from public,anon,authenticated,service_role;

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
    count(*) filter(where team_role='starter' and lower(position) in ('goalkeeper','gk'))
  into v_total,v_players,v_starters,v_substitutes,v_coaches,v_managers,v_goalkeepers
  from public.tournament_participants where team_id=p_team_id;
  if v_t.registration_policy='individual' then
    if v_team.entry_kind<>'individual' or v_players<>1 or v_starters<>1 or v_substitutes<>0 then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  elsif v_t.rules_code='football_balanced_league_playoffs' then
    if v_total<v_rule.squad_min or v_total>v_rule.squad_max or v_players>14
       or v_starters<>11 or v_coaches>1 or v_managers>1 or v_goalkeepers<1 then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  elsif v_players<>v_rule.team_size or v_starters<>v_rule.team_size or v_substitutes<>0 then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514';
  end if;
end;
$$;
revoke all on function private.assert_roster_ready(uuid) from public,anon,authenticated,service_role;

create or replace function private.validate_tournament_matrix()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_rule private.sport_registration_rules; populated boolean;
begin
  select * into v_rule from private.sport_registration_rules where sport_id=new.sport_id;
  if not found then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='23514'; end if;
  if new.registration_policy<>v_rule.registration_policy
     or new.format<>v_rule.tournament_format
     or new.team_size<>v_rule.team_size
     or new.squad_min<>v_rule.squad_min
     or new.squad_max<>v_rule.squad_max
     or new.allow_free_agent<>(v_rule.registration_policy='team_or_free_agent') then
    raise exception 'FAWZ_VALIDATION_FAILED: tournament does not match sport registration matrix' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.sport_id,new.gender_division,new.registration_policy,new.season_year)
      is distinct from (old.sport_id,old.gender_division,old.registration_policy,old.season_year) then
    select exists(select 1 from public.tournament_participants where tournament_id=old.id)
      or exists(select 1 from public.tournament_teams where tournament_id=old.id)
      or exists(select 1 from public.team_invites where tournament_id=old.id)
      or exists(select 1 from public.fixture_draws where tournament_id=old.id)
      or exists(select 1 from public.tournament_matches where tournament_id=old.id)
    into populated;
    if populated then raise exception 'FAWZ_TOURNAMENT_CLASSIFICATION_LOCKED' using errcode='55000'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_tournament_matrix() from public,anon,authenticated,service_role;
drop trigger if exists validate_tournament_matrix on public.tournaments;
create trigger validate_tournament_matrix before insert or update of sport_id,gender_division,registration_policy,season_year,format,team_size,squad_min,squad_max,allow_free_agent
on public.tournaments for each row execute function private.validate_tournament_matrix();

create or replace function private.validate_gendered_roster_write()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_tournament_id uuid; v_user_id uuid; v_policy text;
begin
  if tg_table_name='tournament_participants' then
    v_tournament_id:=new.tournament_id; v_user_id:=new.user_id;
    perform private.assert_tournament_gender_eligibility(v_tournament_id,v_user_id);
    select registration_policy into v_policy from public.tournaments where id=v_tournament_id;
    if v_policy='team_only' and (new.is_free_agent or new.team_id is null) then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='23514'; end if;
  elsif tg_table_name='team_invites' then
    v_tournament_id:=new.tournament_id; v_user_id:=new.player_id;
    perform private.assert_tournament_gender_eligibility(v_tournament_id,v_user_id);
    if not exists(select 1 from public.tournament_teams where id=new.team_id and tournament_id=v_tournament_id) then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  else
    if new.captain_user_id is not null then perform private.assert_tournament_gender_eligibility(new.tournament_id,new.captain_user_id); end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_gendered_roster_write() from public,anon,authenticated,service_role;
drop trigger if exists validate_participant_gender on public.tournament_participants;
create trigger validate_participant_gender before insert or update of tournament_id,user_id,team_id,is_free_agent on public.tournament_participants for each row execute function private.validate_gendered_roster_write();
drop trigger if exists validate_invite_gender on public.team_invites;
create trigger validate_invite_gender before insert or update of tournament_id,team_id,player_id on public.team_invites for each row execute function private.validate_gendered_roster_write();
drop trigger if exists validate_team_captain_gender on public.tournament_teams;
create trigger validate_team_captain_gender before insert or update of tournament_id,captain_user_id on public.tournament_teams for each row execute function private.validate_gendered_roster_write();

create or replace function public.admin_create_tournament(p_tournament jsonb,p_rules_code text,p_format_meta jsonb)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_rule private.sport_registration_rules; v_sport_id uuid; v_division text; v_season integer;
begin
  perform private.assert_release_writes_available(); perform private.require_admin();
  if jsonb_typeof(p_tournament)<>'object' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  v_sport_id:=nullif(p_tournament->>'sport_id','')::uuid;
  v_division:=p_tournament->>'gender_division';
  v_season:=coalesce(nullif(p_tournament->>'season_year','')::integer,2026);
  if v_division not in ('male','female') or v_season not between 2026 and 2100
     or (nullif(btrim(p_tournament->>'name_ar'),'') is null and nullif(btrim(p_tournament->>'name_en'),'') is null) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  select * into v_rule from private.sport_registration_rules where sport_id=v_sport_id;
  if not found then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='23514'; end if;
  perform private.assert_rule_config(p_rules_code,p_format_meta);
  insert into public.tournaments(
    name_ar,name_en,description_ar,description_en,sport_id,format,max_teams,team_size,squad_min,squad_max,
    allow_free_agent,registration_deadline,starts_on,ends_on,default_venue,default_venue_address,
    default_venue_lat,default_venue_lng,cover_emoji,banner_url,rules_code,rules_version,format_meta,status,version,
    gender_division,registration_policy,season_year
  ) values(
    nullif(btrim(p_tournament->>'name_ar'),''),nullif(btrim(p_tournament->>'name_en'),''),
    nullif(btrim(p_tournament->>'description_ar'),''),nullif(btrim(p_tournament->>'description_en'),''),
    v_sport_id,v_rule.tournament_format,nullif(p_tournament->>'max_teams','')::integer,v_rule.team_size,v_rule.squad_min,v_rule.squad_max,
    v_rule.registration_policy='team_or_free_agent',nullif(p_tournament->>'registration_deadline','')::timestamptz,
    nullif(p_tournament->>'starts_on','')::date,nullif(p_tournament->>'ends_on','')::date,
    nullif(btrim(p_tournament->>'default_venue'),''),nullif(btrim(p_tournament->>'default_venue_address'),''),
    nullif(p_tournament->>'default_venue_lat','')::numeric,nullif(p_tournament->>'default_venue_lng','')::numeric,
    nullif(btrim(p_tournament->>'cover_emoji'),''),nullif(btrim(p_tournament->>'banner_url'),''),
    p_rules_code,1,p_format_meta,'upcoming',1,v_division,v_rule.registration_policy,v_season
  ) returning * into v_t;
  return v_t;
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

-- Mutation RPC grants are restored from the maintenance ACL snapshot only
-- after verification. Read-only RPCs remain available for live smoke tests.
do $$
declare signature regprocedure; active_run uuid;
  mutation_signatures regprocedure[] := array[
    'public.register_for_tournament(uuid,text)'::regprocedure,
    'public.unregister_from_tournament(uuid)'::regprocedure,
    'public.create_team(uuid,jsonb)'::regprocedure,
    'public.update_team_presentation(uuid,bigint,text,text,text)'::regprocedure,
    'public.send_team_invite(uuid,bigint,uuid,text,text,text)'::regprocedure,
    'public.accept_team_invite(uuid)'::regprocedure,
    'public.decline_team_invite(uuid,text)'::regprocedure,
    'public.cancel_team_invite(uuid)'::regprocedure,
    'public.leave_tournament_team(uuid)'::regprocedure,
    'public.captain_update_team_member(uuid,uuid,bigint,text,text)'::regprocedure,
    'public.captain_remove_team_member(uuid,uuid,bigint)'::regprocedure,
    'public.transfer_team_captain(uuid,uuid,bigint)'::regprocedure,
    'public.admin_create_tournament(jsonb,text,jsonb)'::regprocedure,
    'public.admin_update_tournament_settings(uuid,bigint,jsonb)'::regprocedure,
    'public.admin_set_registration_state(uuid,bigint,boolean,timestamptz)'::regprocedure,
    'public.admin_lock_rosters(uuid,bigint,boolean)'::regprocedure,
    'public.admin_assign_free_agents(uuid,bigint,text)'::regprocedure,
    'public.admin_form_free_agent_teams(uuid,bigint,uuid[],text)'::regprocedure,
    'public.admin_start_tournament(uuid,bigint)'::regprocedure
  ];
begin
  select run_id into active_run from private.release_maintenance_state where singleton and active;
  foreach signature in array mutation_signatures loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
    if active_run is null then
      execute format('grant execute on function %s to authenticated',signature);
    else
      insert into private.release_acl_snapshot(run_id,object_kind,object_identity,grantee,privilege_type,is_grantable)
      values(active_run,'routine',signature::text,'authenticated','EXECUTE',false)
      on conflict do nothing;
    end if;
  end loop;
end;
$$;

revoke all on function public.get_registration_state(uuid) from public,anon;
grant execute on function public.get_registration_state(uuid) to authenticated;
revoke all on function public.get_free_agent_marketplace(uuid) from public,anon;
grant execute on function public.get_free_agent_marketplace(uuid) to authenticated;
revoke all on function public.get_team_candidates(uuid,text,uuid,integer) from public,anon;
grant execute on function public.get_team_candidates(uuid,text,uuid,integer) to authenticated;
revoke all on function public.get_tournament_readiness(uuid) from public,anon;
grant execute on function public.get_tournament_readiness(uuid) to authenticated;
revoke all on function public.get_admin_tournament_workspace(uuid) from public,anon;
grant execute on function public.get_admin_tournament_workspace(uuid) to authenticated;
revoke all on function public.admin_preview_free_agent_formation(uuid,uuid[]) from public,anon;
grant execute on function public.admin_preview_free_agent_formation(uuid,uuid[]) to authenticated;
