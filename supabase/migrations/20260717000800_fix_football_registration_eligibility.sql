-- The football rules allow all athletes to participate. The six-month
-- tenure requirement applies only when a project start date identifies the
-- athlete as a project professional.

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
    select 1 from public.profiles p where p.id=v_actor
      and p.project_start_date is not null
      and p.project_start_date>current_date-interval '6 months'
  ) then raise exception 'FAWZ_NOT_ELIGIBLE' using errcode='42501'; end if;
  return v_t;
end;
$$;
revoke all on function private.assert_player_mutation(uuid,text) from public,anon,authenticated;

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
    select 1 from public.profiles p where p.id=p_user_id
      and p.project_start_date is not null
      and p.project_start_date>current_date-interval '6 months'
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
