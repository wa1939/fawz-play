create or replace function public.admin_remove_registration(p_tournament_id uuid, p_participant_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid;
  v_tournament public.tournaments;
  v_participant public.tournament_participants;
  v_team public.tournament_teams;
begin
  v_actor := auth.uid();
  if v_actor is null or not public.has_role(v_actor,'admin') then
    raise exception 'FAWZ_FORBIDDEN' using errcode='42501';
  end if;
  if coalesce(btrim(p_reason),'') = '' then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23514';
  end if;
  select * into v_tournament from public.tournaments where id=p_tournament_id for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='02000';
  end if;
  if v_tournament.status='completed' then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23514';
  end if;
  select * into v_participant from public.tournament_participants
  where id=p_participant_id and tournament_id=p_tournament_id for update;
  if not found then
    return;
  end if;
  if v_participant.team_id is not null then
    select * into v_team from public.tournament_teams where id=v_participant.team_id for update;
    if exists(
      select 1 from public.tournament_matches m
      where m.tournament_id=p_tournament_id
        and (m.participant_a_id=v_team.id or m.participant_b_id=v_team.id)
        and m.status <> 'draft'
    ) then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23514';
    end if;
  end if;
  delete from public.team_invites
  where tournament_id=p_tournament_id and player_id=v_participant.user_id and status='pending';
  delete from public.tournament_participants where id=v_participant.id;
  if v_team.id is not null then
    if not exists(select 1 from public.tournament_participants where team_id=v_team.id) then
      delete from public.team_invites where team_id=v_team.id;
      delete from public.tournament_matches
      where tournament_id=p_tournament_id
        and (participant_a_id=v_team.id or participant_b_id=v_team.id)
        and status='draft';
      delete from public.tournament_teams where id=v_team.id;
    else
      update public.tournament_teams
      set captain_user_id=case when captain_user_id=v_participant.user_id then null else captain_user_id end,
          version=version+1
      where id=v_team.id;
    end if;
  end if;
end;
$$;

revoke all on function public.admin_remove_registration(uuid,uuid,text) from public, anon;
grant execute on function public.admin_remove_registration(uuid,uuid,text) to authenticated;
