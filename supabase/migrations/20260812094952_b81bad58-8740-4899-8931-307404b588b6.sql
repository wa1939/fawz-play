create or replace function public.get_tournament_readiness(p_tournament_id uuid)
returns table(code text, severity text, entity_type text, entity_id uuid, details jsonb)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_team record;
  v_rule private.sport_registration_rules;
  v_total integer;
  v_players integer;
  v_starters integer;
  v_substitutes integer;
  v_coaches integer;
  v_managers integer;
  v_goalkeepers integer;
  v_inactive integer;
  v_required integer;
begin
  perform private.require_admin();
  select * into v_tournament
  from public.tournaments tournament
  where tournament.id=p_tournament_id;
  if not found then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;
  select * into v_rule
  from private.sport_registration_rules rule
  where rule.sport_id=v_tournament.sport_id;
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
    select team.id, team.name, team.entry_kind
    from public.tournament_teams team
    where team.tournament_id=p_tournament_id
    order by team.name
  loop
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
      ),
      count(*) filter(where roster.entry_kind='reservation')
    into
      v_total,v_players,v_starters,v_substitutes,
      v_coaches,v_managers,v_goalkeepers,v_inactive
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
        and v_tournament.rules_code='football_balanced_league_playoffs'
    ) roster;
    if v_tournament.rules_code='football_balanced_league_playoffs' then
      if v_inactive>0 then
        return query select
          'INACTIVE_ROSTER_MEMBERS','info','team',v_team.id,
          jsonb_build_object('inactive_count',v_inactive,'team_name',v_team.name);
      end if;
      if v_total<>16 or v_players<>14 or v_coaches<>1
         or v_managers<>1 or v_goalkeepers<1 then
        return query select
          'FOOTBALL_ROSTER_COMPOSITION','blocker','team',v_team.id,
          jsonb_build_object(
            'team_name',v_team.name,
            'players',v_players,'players_required',14,
            'coaches',v_coaches,'coaches_required',1,
            'managers',v_managers,'managers_required',1,
            'goalkeepers',v_goalkeepers,'goalkeepers_required',1,
            'total',v_total,'total_required',16
          );
        continue;
      end if;
    end if;
    begin
      perform private.assert_roster_ready(v_team.id);
    exception when others then
      if v_tournament.registration_policy='individual' then
        v_required := 1;
      elsif v_tournament.rules_code='football_balanced_league_playoffs' then
        v_required := 14;
      else
        v_required := v_rule.team_size;
      end if;
      return query select
        'INVALID_ROSTER','blocker','team',v_team.id,
        jsonb_build_object(
          'reason',sqlerrm,
          'team_name',v_team.name,
          'entry_kind',v_team.entry_kind,
          'players',v_players,
          'players_required',v_required,
          'starters',v_starters,
          'substitutes',v_substitutes,
          'coaches',v_coaches,
          'managers',v_managers,
          'total',v_total
        );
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
    jsonb_build_object(
      'status',match.status,
      'round',match.round,
      'match_order',match.match_order,
      'missing_time',match.scheduled_at is null,
      'missing_venue',nullif(btrim(match.venue),'') is null,
      'home_team',(select team.name from public.tournament_teams team where team.id=match.participant_a_id),
      'away_team',(select team.name from public.tournament_teams team where team.id=match.participant_b_id)
    )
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

revoke all on function public.get_tournament_readiness(uuid) from public;
grant execute on function public.get_tournament_readiness(uuid) to authenticated;
grant execute on function public.get_tournament_readiness(uuid) to service_role;
