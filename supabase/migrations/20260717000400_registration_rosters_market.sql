-- Transactional athlete registration, rosters, invitations, free-agent assignment and tournament readiness.

alter table public.team_invites
  add column if not exists requested_role text not null default 'substitute',
  add column if not exists requested_position text,
  add column if not exists response_reason text;

alter table public.team_invites drop constraint if exists team_invites_team_id_player_id_key;
drop index if exists public.team_invites_pending_team_player_key;
create unique index team_invites_pending_team_player_key
  on public.team_invites(team_id,player_id) where status='pending';

drop function if exists public.accept_team_invite(uuid);
drop function if exists public.decline_team_invite(uuid,text);

alter table public.tournament_participants drop constraint if exists tournament_participants_team_role_check;
alter table public.tournament_participants add constraint tournament_participants_team_role_check
  check (team_role is null or team_role in ('starter','substitute','coach','manager')) not valid;
alter table public.tournament_participants validate constraint tournament_participants_team_role_check;

alter table public.team_invites drop constraint if exists team_invites_requested_role_check;
alter table public.team_invites add constraint team_invites_requested_role_check
  check (requested_role in ('starter','substitute','coach','manager')) not valid;
alter table public.team_invites validate constraint team_invites_requested_role_check;

-- Forward-normalize legacy tournaments that started before the guarded start command existed.
update public.tournaments
set registration_open=false,roster_locked=true
where status in ('in_progress','completed') and (registration_open or not roster_locked);
update public.tournament_teams tt
set is_locked=true,version=version+1
where not is_locked and exists(
  select 1 from public.tournaments t where t.id=tt.tournament_id and t.status in ('in_progress','completed')
);

create or replace function private.lock_tournament(p_tournament_id uuid)
returns void language plpgsql set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tournament_id::text,17000400));
end;
$$;
revoke all on function private.lock_tournament(uuid) from public,anon,authenticated;

create or replace function private.require_active_user()
returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'FAWZ_UNAUTHENTICATED' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles p where p.id=v_actor and p.activated_at is not null) then
    raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501';
  end if;
  return v_actor;
end;
$$;
revoke all on function private.require_active_user() from public,anon,authenticated;

create or replace function private.assert_player_mutation(p_tournament_id uuid,p_mode text default null)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_actor uuid;
begin
  v_actor:=private.require_active_user();
  perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.status<>'upcoming' then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if not v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if v_t.registration_deadline is not null and pg_catalog.now()>v_t.registration_deadline then
    raise exception 'FAWZ_DEADLINE_PASSED' using errcode='55000';
  end if;
  if v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  if p_mode is not null and p_mode not in ('free_agent','individual') then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023'; end if;
  if p_mode='free_agent' and not v_t.allow_free_agent then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023'; end if;
  if p_mode='individual' and v_t.format='team' then raise exception 'FAWZ_MODE_NOT_ALLOWED' using errcode='22023'; end if;
  if v_t.rules_code='football_balanced_league_playoffs' and exists(
    select 1 from public.profiles p where p.id=v_actor and (p.project_start_date is null or p.project_start_date>current_date-interval '6 months')
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  return v_t;
end;
$$;
revoke all on function private.assert_player_mutation(uuid,text) from public,anon,authenticated;

create or replace function private.team_capacity(p_tournament_id uuid)
returns integer language sql stable set search_path='' as $$
  select coalesce(t.squad_max,case when t.rules_code='football_balanced_league_playoffs' then 16 end,9999)
  from public.tournaments t where t.id=p_tournament_id
$$;
revoke all on function private.team_capacity(uuid) from public,anon,authenticated;

create or replace function private.assert_membership_assignment(
  p_tournament_id uuid,p_user_id uuid,p_role text,p_position text,p_team_id uuid default null
)
returns void language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_count integer; v_players integer; v_staff integer;
begin
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if p_role not in ('starter','substitute','coach','manager') then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='22023'; end if;
  if p_role in ('starter','substitute') then
    if nullif(btrim(p_position),'') is null or not exists(
      select 1 from public.player_sport_profiles sp where sp.user_id=p_user_id and sp.sport_id=v_t.sport_id
        and p_position in (sp.position,sp.secondary_position)
    ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='22023'; end if;
  end if;
  if v_t.rules_code='football_balanced_league_playoffs' and exists(
    select 1 from public.profiles p where p.id=p_user_id and (p.project_start_date is null or p.project_start_date>current_date-interval '6 months')
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  if p_team_id is not null then
    select count(*),count(*) filter(where team_role in ('starter','substitute')),count(*) filter(where team_role=p_role)
      into v_count,v_players,v_staff from public.tournament_participants where team_id=p_team_id;
    if v_count>=private.team_capacity(p_tournament_id) then raise exception 'FAWZ_TEAM_FULL' using errcode='23514'; end if;
    if v_t.rules_code='football_balanced_league_playoffs' and p_role in ('starter','substitute') and v_players>=14 then
      raise exception 'FAWZ_TEAM_FULL' using errcode='23514';
    end if;
    if p_role in ('coach','manager') and v_staff>=1 then raise exception 'FAWZ_TEAM_FULL' using errcode='23514'; end if;
  end if;
end;
$$;
revoke all on function private.assert_membership_assignment(uuid,uuid,text,text,uuid) from public,anon,authenticated;

create or replace function private.assert_roster_ready(p_team_id uuid)
returns void language plpgsql stable security definer set search_path='' as $$
declare v_team public.tournament_teams; v_t public.tournaments; v_total integer; v_players integer; v_starters integer; v_coaches integer; v_managers integer; v_goalkeepers integer;
begin
  select * into v_team from public.tournament_teams where id=p_team_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from public.tournaments where id=v_team.tournament_id;
  if v_team.captain_user_id is null then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='23514'; end if;
  select count(*),count(*) filter(where team_role in ('starter','substitute')),count(*) filter(where team_role='starter'),
    count(*) filter(where team_role='coach'),count(*) filter(where team_role='manager'),
    count(*) filter(where team_role in ('starter','substitute') and lower(coalesce(position,'')) in ('goalkeeper','gk','حارس مرمى','حارس'))
  into v_total,v_players,v_starters,v_coaches,v_managers,v_goalkeepers
  from public.tournament_participants where team_id=p_team_id;
  if v_total=0 or v_total>private.team_capacity(v_team.tournament_id) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
  if v_t.rules_code='football_balanced_league_playoffs' and (
    v_total<12 or v_total>16 or v_players>14 or v_starters<>11 or v_coaches>1 or v_managers>1 or v_goalkeepers<1
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
end;
$$;
revoke all on function private.assert_roster_ready(uuid) from public,anon,authenticated;

create or replace function public.register_for_tournament(p_tournament_id uuid,p_registration_mode text)
returns public.tournament_participants language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams; v_position text; v_team_count integer;
begin
  v_actor:=private.require_active_user();
  select * into v_t from private.assert_player_mutation(p_tournament_id,p_registration_mode);
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor for update;
  if found then return v_p; end if;
  if v_t.max_teams is not null and private.team_capacity(p_tournament_id)<9999 and (
    select count(*) from public.tournament_participants where tournament_id=p_tournament_id
  )>=v_t.max_teams*private.team_capacity(p_tournament_id) then raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514'; end if;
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
  else
    insert into public.tournament_participants(tournament_id,user_id,is_free_agent,position)
    values(p_tournament_id,v_actor,true,v_position) returning * into v_p;
  end if;
  return v_p;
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
      delete from public.tournament_participants where id=v_p.id;
      delete from public.tournament_teams where id=v_team.id;
      return;
    end if;
  end if;
  delete from public.tournament_participants where id=v_p.id;
end;
$$;

create or replace function public.create_team(p_tournament_id uuid,p_team jsonb)
returns public.tournament_teams language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams; v_unknown boolean; v_role text; v_position text; v_rows integer;
begin
  v_actor:=private.require_active_user(); select * into v_t from private.assert_player_mutation(p_tournament_id,null);
  if jsonb_typeof(p_team)<>'object' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select exists(select 1 from jsonb_object_keys(p_team) k where k not in ('name','crest_url','club_code','role','position')) into v_unknown;
  if v_unknown or nullif(btrim(p_team->>'name'),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor for update;
  if not found or v_p.team_id is not null then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  if v_t.max_teams is not null and (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)>=v_t.max_teams then
    raise exception 'FAWZ_TOURNAMENT_FULL' using errcode='23514'; end if;
  v_role:=p_team->>'role'; v_position:=nullif(btrim(p_team->>'position'),'');
  perform private.assert_membership_assignment(p_tournament_id,v_actor,v_role,v_position,null);
  insert into public.tournament_teams(tournament_id,name,crest_url,club_code,captain_user_id,entry_kind,is_locked,version)
  values(p_tournament_id,btrim(p_team->>'name'),nullif(btrim(p_team->>'crest_url'),''),nullif(btrim(p_team->>'club_code'),''),v_actor,'team',false,1)
  returning * into v_team;
  update public.tournament_participants set team_id=v_team.id,is_free_agent=false,team_role=v_role,position=v_position where id=v_p.id and team_id is null;
  get diagnostics v_rows=row_count; if v_rows<>1 then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  return v_team;
end;
$$;

create or replace function public.update_team_presentation(p_team_id uuid,p_expected_version bigint,p_name text,p_crest_url text,p_club_code text)
returns public.tournament_teams language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_team public.tournament_teams; v_t public.tournaments;
begin
  v_actor:=private.require_active_user(); select * into v_team from public.tournament_teams where id=p_team_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.lock_tournament(v_team.tournament_id); select * into v_t from public.tournaments where id=v_team.tournament_id for update;
  if v_team.captain_user_id<>v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  if v_team.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' or v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  if nullif(btrim(p_name),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  update public.tournament_teams set name=btrim(p_name),crest_url=nullif(btrim(p_crest_url),''),club_code=nullif(btrim(p_club_code),''),version=version+1 where id=p_team_id returning * into v_team;
  return v_team;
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
  select * into v_t from private.assert_player_mutation(v_team.tournament_id,null);
  select * into v_team from public.tournament_teams where id=p_team_id for update;
  if v_team.captain_user_id<>v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  if v_team.version<>p_expected_team_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if p_invitee_user_id=v_actor then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select * into v_p from public.tournament_participants where tournament_id=v_team.tournament_id and user_id=p_invitee_user_id for update;
  if not found then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  if v_p.team_id is not null then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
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
  select * into v_t from private.assert_player_mutation(v_invite.tournament_id,null);
  select * into v_invite from public.team_invites where id=p_invite_id for update;
  if v_invite.player_id<>v_actor then raise exception 'FAWZ_FORBIDDEN' using errcode='42501'; end if;
  if v_invite.status<>'pending' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  select * into v_team from public.tournament_teams where id=v_invite.team_id for update;
  select * into v_p from public.tournament_participants where tournament_id=v_invite.tournament_id and user_id=v_actor for update;
  if not found then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  if v_p.team_id is not null then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  perform private.assert_membership_assignment(v_invite.tournament_id,v_actor,v_invite.requested_role,v_invite.requested_position,v_team.id);
  update public.tournament_participants set team_id=v_team.id,is_free_agent=false,team_role=v_invite.requested_role,position=v_invite.requested_position where id=v_p.id and team_id is null;
  get diagnostics v_rows=row_count; if v_rows<>1 then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
  update public.team_invites set status='accepted',responded_at=now() where id=p_invite_id and status='pending';
  get diagnostics v_rows=row_count; if v_rows<>1 then raise exception 'FAWZ_CONFLICT' using errcode='40001'; end if;
  update public.team_invites set status='cancelled',responded_at=now(),response_reason='claimed_by_another_team'
    where tournament_id=v_invite.tournament_id and player_id=v_actor and status='pending' and id<>p_invite_id;
  update public.tournament_teams set version=version+1 where id=v_team.id;
  select * into v_p from public.tournament_participants where id=v_p.id; return v_p;
end;
$$;

create or replace function public.decline_team_invite(p_invite_id uuid,p_reason text)
returns public.team_invites language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_i public.team_invites; v_t public.tournaments; v_rows integer;
begin
  v_actor:=private.require_active_user(); select * into v_i from public.team_invites where id=p_invite_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from private.assert_player_mutation(v_i.tournament_id,null);
  if nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  update public.team_invites set status='declined',responded_at=now(),response_reason=btrim(p_reason)
    where id=p_invite_id and player_id=v_actor and status='pending' returning * into v_i;
  get diagnostics v_rows=row_count; if v_rows<>1 then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  return v_i;
end;
$$;

create or replace function public.cancel_team_invite(p_invite_id uuid)
returns public.team_invites language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_i public.team_invites; v_team public.tournament_teams; v_t public.tournaments; v_rows integer;
begin
  v_actor:=private.require_active_user(); select * into v_i from public.team_invites where id=p_invite_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from private.assert_player_mutation(v_i.tournament_id,null);
  select * into v_team from public.tournament_teams where id=v_i.team_id for update;
  if v_team.captain_user_id<>v_actor then raise exception 'FAWZ_CAPTAIN_REQUIRED' using errcode='42501'; end if;
  update public.team_invites set status='cancelled',responded_at=now(),response_reason='cancelled_by_captain'
    where id=p_invite_id and status='pending' returning * into v_i;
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
  update public.tournament_participants set team_id=null,is_free_agent=true,team_role=null where id=v_p.id;
  update public.tournament_teams set version=version+1 where id=v_team.id;
end;
$$;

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
  perform private.assert_membership_assignment(v_team.tournament_id,v_p.user_id,p_role,nullif(btrim(p_position),''),null);
  update public.tournament_participants set team_role=p_role,position=nullif(btrim(p_position),'') where id=v_p.id returning * into v_p;
  update public.tournament_teams set version=version+1 where id=p_team_id; return v_p;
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
  update public.tournament_participants set team_id=null,is_free_agent=true,team_role=null where id=v_p.id;
  update public.tournament_teams set version=version+1 where id=p_team_id;
end;
$$;

create or replace function public.admin_set_registration_state(
  p_tournament_id uuid,p_expected_version bigint,p_registration_open boolean,p_registration_deadline timestamptz
)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments;
begin
  perform private.require_admin(); perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' or v_t.roster_locked then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  update public.tournaments set registration_open=p_registration_open,registration_deadline=p_registration_deadline,version=version+1 where id=p_tournament_id returning * into v_t;
  return v_t;
end;
$$;

create or replace function public.admin_lock_rosters(p_tournament_id uuid,p_expected_version bigint,p_locked boolean)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_team record;
begin
  perform private.require_admin(); perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  if p_locked then
    if v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
    if not exists(select 1 from public.tournament_teams where tournament_id=p_tournament_id) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='23514'; end if;
    for v_team in select id from public.tournament_teams where tournament_id=p_tournament_id order by id loop
      perform private.assert_roster_ready(v_team.id);
    end loop;
  elsif v_t.fixtures_published_at is not null or exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id) then
    raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000';
  end if;
  update public.tournament_teams set is_locked=p_locked,version=version+1 where tournament_id=p_tournament_id and is_locked is distinct from p_locked;
  update public.tournaments set roster_locked=p_locked,version=version+1 where id=p_tournament_id returning * into v_t; return v_t;
end;
$$;

create or replace function public.admin_assign_free_agents(p_tournament_id uuid,p_expected_version bigint,p_random_seed text)
returns integer language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments; v_agent record; v_team public.tournament_teams; v_assigned integer:=0; v_rows integer;
begin
  perform private.require_admin(); if nullif(btrim(p_random_seed),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  perform private.lock_tournament(p_tournament_id); select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' or v_t.registration_open then raise exception 'FAWZ_REGISTRATION_CLOSED' using errcode='55000'; end if;
  if v_t.roster_locked then raise exception 'FAWZ_ROSTER_LOCKED' using errcode='55000'; end if;
  perform 1 from public.tournament_teams where tournament_id=p_tournament_id order by id for update;
  perform 1 from public.tournament_participants where tournament_id=p_tournament_id and is_free_agent and team_id is null order by id for update;
  for v_agent in select p.* from public.tournament_participants p where p.tournament_id=p_tournament_id and p.is_free_agent and p.team_id is null and p.position is not null
    order by encode(extensions.digest(p_random_seed||':'||p.id::text,'sha256'),'hex'),p.id loop
    select tt.* into v_team from public.tournament_teams tt
      where tt.tournament_id=p_tournament_id and tt.entry_kind='team' and tt.captain_user_id is not null
        and (select count(*) from public.tournament_participants p where p.team_id=tt.id)<private.team_capacity(p_tournament_id)
        and (select count(*) from public.tournament_participants p where p.team_id=tt.id and p.team_role in ('starter','substitute'))<case when v_t.rules_code='football_balanced_league_playoffs' then 14 else 9999 end
      order by encode(extensions.digest(p_random_seed||':'||tt.id::text,'sha256'),'hex'),tt.id limit 1;
    if found then
      perform private.assert_membership_assignment(p_tournament_id,v_agent.user_id,'substitute',v_agent.position,null);
      update public.tournament_participants set team_id=v_team.id,is_free_agent=false,team_role='substitute' where id=v_agent.id and team_id is null;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception 'FAWZ_PLAYER_ALREADY_CLAIMED' using errcode='23505'; end if;
      update public.tournament_teams set version=version+1 where id=v_team.id; v_assigned:=v_assigned+1;
    end if;
  end loop;
  update public.tournaments set version=version+1 where id=p_tournament_id; return v_assigned;
end;
$$;

create or replace function public.get_registration_state(p_tournament_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid; v_t public.tournaments; v_p public.tournament_participants; v_team public.tournament_teams; v_code text; v_mode text;
begin
  v_actor:=private.require_active_user(); select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_p from public.tournament_participants where tournament_id=p_tournament_id and user_id=v_actor;
  if v_p.team_id is not null then select * into v_team from public.tournament_teams where id=v_p.team_id; end if;
  v_mode:=case when v_p.id is null then null when v_p.is_free_agent then 'free_agent' when v_team.entry_kind='individual' then 'individual' else 'team' end;
  v_code:=case when v_t.status<>'upcoming' then 'REGISTRATION_CLOSED' when v_t.roster_locked then 'ROSTER_LOCKED'
    when not v_t.registration_open then 'REGISTRATION_CLOSED' when v_t.registration_deadline is not null and now()>v_t.registration_deadline then 'DEADLINE_PASSED' else null end;
  return jsonb_build_object('registered',v_p.id is not null,'participant_id',v_p.id,'mode',v_mode,'team_id',v_p.team_id,
    'registration_open',v_t.registration_open,'roster_locked',v_t.roster_locked,'deadline',v_t.registration_deadline,
    'can_mutate',v_code is null,'blocking_code',v_code);
end;
$$;

create or replace function public.get_free_agent_marketplace(p_tournament_id uuid)
returns table(participant_id uuid,user_id uuid,full_name_ar text,full_name_en text,avatar_url text,"position" text,secondary_position text,
  skill_level integer,years_playing integer,preferred_side text,availability text[],bio text,endorsement_count integer,pending_invite_status text)
language sql stable security definer set search_path='' as $$
  select p.id,p.user_id,pr.full_name_ar,pr.full_name_en,pr.avatar_url,sp.position,sp.secondary_position,sp.skill_level,
    sp.years_playing,sp.preferred_side,sp.availability,sp.bio,
    (select count(*)::integer from public.player_endorsements e where e.player_id=p.user_id and e.sport_id=t.sport_id),
    (select i.status from public.team_invites i where i.tournament_id=p_tournament_id and i.player_id=p.user_id and i.invited_by=auth.uid() and i.status='pending' order by i.created_at desc limit 1)
  from public.tournament_participants p join public.tournaments t on t.id=p.tournament_id
  join public.profiles pr on pr.id=p.user_id left join public.player_sport_profiles sp on sp.user_id=p.user_id and sp.sport_id=t.sport_id
  where p.tournament_id=p_tournament_id and p.is_free_agent and p.team_id is null and pr.activated_at is not null
  order by coalesce(pr.full_name_en,pr.full_name_ar),p.id
$$;

create or replace function public.get_tournament_readiness(p_tournament_id uuid)
returns table(code text,severity text,entity_type text,entity_id uuid,details jsonb)
language plpgsql stable security definer set search_path='' as $$
declare v_t public.tournaments; v_team record;
begin
  perform private.require_admin(); select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.registration_open then return query select 'REGISTRATION_STILL_OPEN','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  if not v_t.roster_locked then return query select 'ROSTERS_NOT_LOCKED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  if not exists(select 1 from public.tournament_teams where tournament_id=p_tournament_id) then return query select 'NO_ENTRANTS','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  for v_team in select tt.id from public.tournament_teams tt where tt.tournament_id=p_tournament_id loop
    begin perform private.assert_roster_ready(v_team.id);
    exception when others then return query select 'INVALID_ROSTER','blocker','team',v_team.id,jsonb_build_object('reason',sqlerrm); end;
  end loop;
  if v_t.rules_code='football_balanced_league_playoffs' and (
    (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)<>18
    or exists(select 1 from public.tournament_teams where tournament_id=p_tournament_id and (pot is null or not is_locked))
  ) then return query select 'FOOTBALL_DRAW_NOT_READY','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  if not exists(select 1 from public.fixture_draws where tournament_id=p_tournament_id and status='published') then return query select 'FIXTURES_NOT_PUBLISHED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  return query select 'FIXTURE_LOGISTICS_MISSING','blocker','match',m.id,jsonb_build_object('status',m.status)
    from public.tournament_matches m where m.tournament_id=p_tournament_id and m.status in ('draft','scheduled') and (m.scheduled_at is null or nullif(btrim(m.venue),'') is null);
  if exists(select 1 from public.tournament_tiebreak_resolutions r where r.tournament_id=p_tournament_id and r.superseded_at is null and cardinality(r.ordered_team_ids)<2)
  then return query select 'TIEBREAK_UNRESOLVED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
end;
$$;

create or replace function public.get_admin_tournament_workspace(p_tournament_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  perform private.require_admin();
  if not exists(select 1 from public.tournaments where id=p_tournament_id) then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select jsonb_build_object(
    'tournament',(select to_jsonb(t) from public.tournaments t where t.id=p_tournament_id),
    'teams',coalesce((select jsonb_agg(to_jsonb(tt) order by tt.name) from public.tournament_teams tt where tt.tournament_id=p_tournament_id),'[]'::jsonb),
    'participants',coalesce((select jsonb_agg(to_jsonb(p) order by p.registered_at) from public.tournament_participants p where p.tournament_id=p_tournament_id),'[]'::jsonb),
    'pending_invites',(select count(*) from public.team_invites i where i.tournament_id=p_tournament_id and i.status='pending'),
    'unassigned_free_agents',(select count(*) from public.tournament_participants p where p.tournament_id=p_tournament_id and p.is_free_agent and p.team_id is null),
    'readiness',coalesce((select jsonb_agg(to_jsonb(r)) from public.get_tournament_readiness(p_tournament_id) r),'[]'::jsonb)
  ) into v_result; return v_result;
end;
$$;

create or replace function public.admin_start_tournament(p_tournament_id uuid,p_expected_version bigint)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments;
begin
  perform private.require_admin(); perform private.lock_tournament(p_tournament_id);
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.status='in_progress' and v_t.version=p_expected_version then return v_t; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.status<>'upcoming' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='55000'; end if;
  if exists(select 1 from public.get_tournament_readiness(p_tournament_id) r where r.severity='blocker') then raise exception 'FAWZ_FINAL_NOT_READY' using errcode='55000'; end if;
  update public.tournaments set status='in_progress',registration_open=false,roster_locked=true,version=version+1 where id=p_tournament_id returning * into v_t; return v_t;
end;
$$;

-- Structural writes are command-owned. Existing scoped SELECT policies remain available.
revoke insert,update,delete on public.tournament_participants from authenticated;
revoke insert,update,delete on public.tournament_teams from authenticated;
revoke insert,update,delete on public.team_invites from authenticated;
drop policy if exists "Users can register themselves" on public.tournament_participants;
drop policy if exists "Users can unregister themselves" on public.tournament_participants;
drop policy if exists "Users can create teams" on public.tournament_teams;
drop policy if exists "invites insert captain" on public.team_invites;
drop policy if exists "invites update player_or_captain" on public.team_invites;

drop function if exists public.assign_free_agents_to_teams(uuid);

do $$ declare fn regprocedure; begin
  foreach fn in array array[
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
    'public.admin_lock_rosters(uuid,bigint,boolean)'::regprocedure,
    'public.admin_set_registration_state(uuid,bigint,boolean,timestamptz)'::regprocedure,
    'public.admin_assign_free_agents(uuid,bigint,text)'::regprocedure,
    'public.admin_start_tournament(uuid,bigint)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to authenticated',fn);
  end loop;
end; $$;

revoke all on function public.get_registration_state(uuid) from public,anon;
grant execute on function public.get_registration_state(uuid) to authenticated;
revoke all on function public.get_free_agent_marketplace(uuid) from public,anon;
grant execute on function public.get_free_agent_marketplace(uuid) to authenticated;
revoke all on function public.get_tournament_readiness(uuid) from public,anon;
grant execute on function public.get_tournament_readiness(uuid) to authenticated;
revoke all on function public.get_admin_tournament_workspace(uuid) from public,anon;
grant execute on function public.get_admin_tournament_workspace(uuid) to authenticated;
