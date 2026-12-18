drop function if exists public.get_team_candidates(uuid,text,uuid,integer);

create function public.get_team_candidates(p_team_id uuid, p_search text, p_after_user_id uuid, p_page_size integer)
returns table(user_id uuid, full_name_ar text, full_name_en text, avatar_url text, "position" text, secondary_position text, is_registered boolean, pending_invite boolean, in_other_team boolean)
language plpgsql
stable
security definer
set search_path = public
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
    ),
    participant.team_id is not null and participant.team_id<>p_team_id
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
    and (participant.team_id is null or participant.team_id<>p_team_id)
    and (p_after_user_id is null or profile.id>p_after_user_id)
    and (
      v_search is null
      or lower(
        coalesce(profile.full_name_ar,'')||' '||coalesce(profile.full_name_en,'')||' '||coalesce(profile.email,'')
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

revoke all on function public.get_team_candidates(uuid,text,uuid,integer) from public, anon;
grant execute on function public.get_team_candidates(uuid,text,uuid,integer) to authenticated;
