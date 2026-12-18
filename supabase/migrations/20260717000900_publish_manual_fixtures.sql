-- Manual fixtures are the canonical fixture path for rule sets without a draw
-- engine. Creating one must therefore publish the fixture set; otherwise the
-- tournament can never satisfy the server readiness gate.
create or replace function public.admin_create_match(
  p_tournament_id uuid,p_expected_tournament_version bigint,p_group_id uuid,p_stage text,
  p_round integer,p_match_order integer,p_participant_a_id uuid,p_participant_b_id uuid
)
returns public.tournament_matches
language plpgsql security definer set search_path=''
as $$
declare v_tournament public.tournaments; v_match public.tournament_matches;
begin
  perform private.require_admin();
  select * into v_tournament from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_tournament.version<>p_expected_tournament_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if p_stage not in ('league','group','play_in','round_of_32','round_of_16','quarterfinal','semifinal','final','manual')
     or p_round<1 or p_match_order<1 or p_participant_a_id=p_participant_b_id then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if p_participant_a_id is not null and not exists(select 1 from public.tournament_teams where id=p_participant_a_id and tournament_id=p_tournament_id) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
  if p_participant_b_id is not null and not exists(select 1 from public.tournament_teams where id=p_participant_b_id and tournament_id=p_tournament_id) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
  if p_group_id is not null and not exists(select 1 from public.tournament_groups where id=p_group_id and tournament_id=p_tournament_id) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
  update public.tournaments
  set version=version+1,
      fixture_revision=fixture_revision+1,
      fixtures_published_at=coalesce(fixtures_published_at,now())
  where id=p_tournament_id;
  insert into public.tournament_matches(
    tournament_id,sport_id,group_id,stage,round,match_order,
    participant_a_id,participant_b_id,participant_a_type,status,is_live
  ) values(
    p_tournament_id,v_tournament.sport_id,p_group_id,p_stage,p_round,p_match_order,
    p_participant_a_id,p_participant_b_id,'team','draft',false
  ) returning * into v_match;
  return v_match;
end;
$$;

revoke all on function public.admin_create_match(uuid,bigint,uuid,text,integer,integer,uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_create_match(uuid,bigint,uuid,text,integer,integer,uuid,uuid) to authenticated;

comment on function public.admin_create_match(uuid,bigint,uuid,text,integer,integer,uuid,uuid)
is 'Creates and publishes a manual fixture while advancing the tournament fixture revision.';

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
  if not exists(select 1 from public.fixture_draws where tournament_id=p_tournament_id and status='published')
     and not (v_t.fixtures_published_at is not null and exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id))
  then return query select 'FIXTURES_NOT_PUBLISHED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
  return query select 'FIXTURE_LOGISTICS_MISSING','blocker','match',m.id,jsonb_build_object('status',m.status)
    from public.tournament_matches m where m.tournament_id=p_tournament_id and m.status in ('draft','scheduled') and (m.scheduled_at is null or nullif(btrim(m.venue),'') is null);
  if exists(select 1 from public.tournament_tiebreak_resolutions r where r.tournament_id=p_tournament_id and r.superseded_at is null and cardinality(r.ordered_team_ids)<2)
  then return query select 'TIEBREAK_UNRESOLVED','blocker','tournament',p_tournament_id,'{}'::jsonb; end if;
end;
$$;

revoke all on function public.get_tournament_readiness(uuid) from public,anon,authenticated;
grant execute on function public.get_tournament_readiness(uuid) to authenticated;
