-- Authoritative match lifecycle, scoring, events, lineups and finalization.

-- Preflight: dependency graphs must be acyclic and completed legacy mirrors
-- must be decisive before they are promoted to canonical results.
do $$
declare violation_count bigint;
begin
  with recursive walk as (
    select m.id root_id, m.id current_id, array[m.id] path, false cycle
    from public.tournament_matches m
    union all
    select w.root_id, source_id, w.path || source_id, source_id=any(w.path)
    from walk w
    join public.tournament_matches m on m.id=w.current_id
    cross join lateral unnest(array[m.source_a_match_id,m.source_b_match_id]) source_id
    where source_id is not null and not w.cycle
  )
  select count(distinct root_id) into violation_count from walk where cycle;
  if violation_count > 0 then
    raise exception 'FAWZ_VALIDATION_FAILED: % source dependency cycles', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_matches m
  where m.status='completed' and m.result_payload is null
    and (
      m.score_a is null or m.score_b is null
      or m.score_a !~ '^\d+$' or m.score_b !~ '^\d+$'
      or m.score_a::numeric=m.score_b::numeric
      or m.winner_id is null
      or m.winner_id <> case when m.score_a::numeric>m.score_b::numeric
        then m.participant_a_id else m.participant_b_id end
    );
  if violation_count > 0 then
    raise exception 'FAWZ_VALIDATION_FAILED: % completed legacy results are ambiguous', violation_count;
  end if;
end;
$$;

create or replace function private.derive_match_result(
  p_stage text,
  p_rules_code text,
  p_payload jsonb
)
returns jsonb
language plpgsql
immutable
set search_path=''
as $$
declare
  v_kind text;
  v_home integer;
  v_away integer;
  v_home_sets integer := 0;
  v_away_sets integer := 0;
  v_winner_side text;
  v_decider jsonb;
  v_set jsonb;
  v_unknown boolean;
  v_index integer := 0;
begin
  if jsonb_typeof(p_payload)<>'object' then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  if p_payload->>'schema_version'<>'1' then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  v_kind := p_payload->>'kind';

  if v_kind='aggregate' then
    select exists(select 1 from jsonb_object_keys(p_payload) key
      where key not in ('schema_version','kind','home','away','decider')) into v_unknown;
    if v_unknown
       or jsonb_typeof(p_payload->'home')<>'number'
       or jsonb_typeof(p_payload->'away')<>'number' then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    if (p_payload->>'home')::numeric<>trunc((p_payload->>'home')::numeric)
       or (p_payload->>'away')::numeric<>trunc((p_payload->>'away')::numeric)
       or (p_payload->>'home')::numeric<0 or (p_payload->>'away')::numeric<0
       or (p_payload->>'home')::numeric>2147483647 or (p_payload->>'away')::numeric>2147483647 then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    v_home := (p_payload->>'home')::integer;
    v_away := (p_payload->>'away')::integer;
    v_decider := p_payload->'decider';

    if v_decider is not null then
      if v_home<>v_away or jsonb_typeof(v_decider)<>'object' then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      if v_decider->>'kind'='penalties' then
        select exists(select 1 from jsonb_object_keys(v_decider) key
          where key not in ('kind','home','away')) into v_unknown;
        if v_unknown or jsonb_typeof(v_decider->'home')<>'number'
           or jsonb_typeof(v_decider->'away')<>'number' then
          raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
        end if;
        if (v_decider->>'home')::numeric<>trunc((v_decider->>'home')::numeric)
           or (v_decider->>'away')::numeric<>trunc((v_decider->>'away')::numeric)
           or (v_decider->>'home')::numeric<0 or (v_decider->>'away')::numeric<0
           or (v_decider->>'home')::numeric=(v_decider->>'away')::numeric then
          raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
        end if;
        v_winner_side := case when (v_decider->>'home')::numeric>(v_decider->>'away')::numeric then 'home' else 'away' end;
      elsif v_decider->>'kind'='walkover' then
        select exists(select 1 from jsonb_object_keys(v_decider) key
          where key not in ('kind','winner')) into v_unknown;
        if v_unknown or v_decider->>'winner' not in ('home','away') then
          raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
        end if;
        v_winner_side := v_decider->>'winner';
      elsif v_decider->>'kind'='admin_decision' then
        select exists(select 1 from jsonb_object_keys(v_decider) key
          where key not in ('kind','winner','note')) into v_unknown;
        if v_unknown or v_decider->>'winner' not in ('home','away')
           or nullif(btrim(v_decider->>'note'),'') is null then
          raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
        end if;
        v_winner_side := v_decider->>'winner';
      else
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
    elsif v_home=v_away then
      if p_stage not in ('league','group')
         or p_rules_code not in (
           'football_balanced_league_playoffs','padel_groups_knockout',
           'volleyball_groups_knockout','generic_league'
         ) then
        raise exception 'FAWZ_TIE_REQUIRES_RESOLUTION' using errcode='22023';
      end if;
      v_winner_side := null;
    else
      v_winner_side := case when v_home>v_away then 'home' else 'away' end;
    end if;

    return jsonb_build_object(
      'winner_side',v_winner_side,'home',v_home,'away',v_away,
      'sets','[]'::jsonb,'home_sets',null,'away_sets',null
    );
  elsif v_kind='sets' then
    select exists(select 1 from jsonb_object_keys(p_payload) key
      where key not in ('schema_version','kind','sets','walkover')) into v_unknown;
    if v_unknown or jsonb_typeof(p_payload->'sets')<>'array'
       or jsonb_array_length(p_payload->'sets')<1
       or jsonb_array_length(p_payload->'sets')>15 then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;

    for v_set in select value from jsonb_array_elements(p_payload->'sets')
    loop
      v_index := v_index + 1;
      select exists(select 1 from jsonb_object_keys(v_set) key
        where key not in ('home','away','home_tiebreak','away_tiebreak')) into v_unknown;
      if v_unknown or jsonb_typeof(v_set)<>'object'
         or jsonb_typeof(v_set->'home')<>'number' or jsonb_typeof(v_set->'away')<>'number'
         or (v_set->>'home')::numeric<>trunc((v_set->>'home')::numeric)
         or (v_set->>'away')::numeric<>trunc((v_set->>'away')::numeric)
         or (v_set->>'home')::numeric<0 or (v_set->>'away')::numeric<0
         or (v_set->>'home')::numeric=(v_set->>'away')::numeric
         or ((v_set ? 'home_tiebreak')<>(v_set ? 'away_tiebreak')) then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      if v_set ? 'home_tiebreak' and (
        jsonb_typeof(v_set->'home_tiebreak')<>'number'
        or jsonb_typeof(v_set->'away_tiebreak')<>'number'
        or (v_set->>'home_tiebreak')::numeric<>trunc((v_set->>'home_tiebreak')::numeric)
        or (v_set->>'away_tiebreak')::numeric<>trunc((v_set->>'away_tiebreak')::numeric)
        or (v_set->>'home_tiebreak')::numeric<0 or (v_set->>'away_tiebreak')::numeric<0
      ) then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      if (v_set->>'home')::numeric>(v_set->>'away')::numeric then
        v_home_sets := v_home_sets+1;
      else
        v_away_sets := v_away_sets+1;
      end if;
    end loop;

    if p_payload ? 'walkover' then
      if p_payload->>'walkover' not in ('home','away') then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      v_winner_side := p_payload->>'walkover';
    elsif v_home_sets=v_away_sets then
      raise exception 'FAWZ_TIE_REQUIRES_RESOLUTION' using errcode='22023';
    else
      v_winner_side := case when v_home_sets>v_away_sets then 'home' else 'away' end;
    end if;

    return jsonb_build_object(
      'winner_side',v_winner_side,'home',v_home_sets,'away',v_away_sets,
      'sets',p_payload->'sets','home_sets',v_home_sets,'away_sets',v_away_sets
    );
  end if;

  raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;
revoke all on function private.derive_match_result(text,text,jsonb) from public,anon,authenticated;

create or replace function private.dependent_match_started(p_match_id uuid)
returns boolean
language sql
stable
set search_path=''
as $$
  select exists(
    select 1
    from public.tournament_matches d
    where (d.source_a_match_id=p_match_id or d.source_b_match_id=p_match_id)
      and (
        d.status in ('live','completed') or d.result_payload is not null
        or exists(select 1 from public.match_events e where e.match_id=d.id)
        or exists(select 1 from public.match_attendance a where a.match_id=d.id)
        or exists(select 1 from public.match_lineup_publications l where l.match_id=d.id)
      )
  );
$$;
revoke all on function private.dependent_match_started(uuid) from public,anon,authenticated;

-- Promote deterministic legacy results.
update public.tournament_matches
set result_payload=jsonb_build_object(
      'schema_version',1,'kind','aggregate',
      'home',score_a::integer,'away',score_b::integer
    ),
    result_revision=greatest(result_revision,1),
    completed_at=coalesce(completed_at,created_at),
    is_live=false
where status='completed' and result_payload is null;

insert into public.match_result_history(
  match_id,tournament_id,revision,old_result,new_result,reason,acted_by
)
select id,tournament_id,result_revision,null,result_payload,'legacy_result_backfill',null
from public.tournament_matches
where status='completed'
on conflict(match_id,revision) do nothing;

alter table public.tournament_matches
  add constraint tournament_matches_terminal_result_check
  check (
    (status='completed' and result_payload is not null and completed_at is not null)
    or (status<>'completed' and result_payload is null)
  ) not valid;
alter table public.tournament_matches validate constraint tournament_matches_terminal_result_check;

create or replace function public.admin_update_match_logistics(
  p_match_id uuid,
  p_expected_version bigint,
  p_scheduled_at timestamptz,
  p_venue text,
  p_venue_address text,
  p_venue_lat numeric,
  p_venue_lng numeric,
  p_notes text
)
returns public.tournament_matches
language plpgsql
security definer
set search_path=''
as $$
declare v_match public.tournament_matches;
begin
  perform private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if (p_venue_lat is null)<>(p_venue_lng is null)
     or (p_venue_lat is not null and (p_venue_lat not between -90 and 90 or p_venue_lng not between -180 and 180)) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  update public.tournament_matches
  set scheduled_at=p_scheduled_at,
      scheduled_time=case when p_scheduled_at is null then null else to_char(p_scheduled_at,'HH24:MI') end,
      venue=nullif(btrim(p_venue),''), venue_address=nullif(btrim(p_venue_address),''),
      venue_lat=p_venue_lat, venue_lng=p_venue_lng, notes=nullif(btrim(p_notes),''),
      version=version+1
  where id=p_match_id returning * into v_match;
  return v_match;
end;
$$;

create or replace function public.admin_batch_update_match_logistics(
  p_tournament_id uuid,
  p_updates jsonb
)
returns setof public.tournament_matches
language plpgsql
security definer
set search_path=''
as $$
declare item jsonb;
begin
  perform private.require_admin();
  if jsonb_typeof(p_updates)<>'array' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_updates) order by value->>'match_id'
  loop
    if not exists(select 1 from public.tournament_matches where id=(item->>'match_id')::uuid and tournament_id=p_tournament_id) then
      raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
    end if;
    return query select * from public.admin_update_match_logistics(
      (item->>'match_id')::uuid,(item->>'expected_version')::bigint,
      nullif(item->>'scheduled_at','')::timestamptz,item->>'venue',item->>'venue_address',
      nullif(item->>'venue_lat','')::numeric,nullif(item->>'venue_lng','')::numeric,item->>'notes'
    );
  end loop;
end;
$$;

create or replace function public.admin_transition_match(
  p_match_id uuid,
  p_expected_version bigint,
  p_to_status text,
  p_reason text,
  p_current_minute integer,
  p_current_period text
)
returns public.tournament_matches
language plpgsql
security definer
set search_path=''
as $$
declare
  v_match public.tournament_matches;
  v_tournament public.tournaments;
  v_allowed boolean := false;
begin
  perform private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  select * into v_tournament from public.tournaments where id=v_match.tournament_id for update;

  v_allowed := case v_match.status
    when 'draft' then p_to_status in ('scheduled','cancelled')
    when 'scheduled' then p_to_status in ('live','postponed','cancelled')
    when 'live' then p_to_status='postponed'
    when 'postponed' then p_to_status in ('scheduled','cancelled')
    else false end;
  if not v_allowed or p_to_status='completed' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  if p_to_status='scheduled' then
    if v_match.participant_a_id is null or v_match.participant_b_id is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    if v_match.scheduled_at is null or v_match.scheduled_at<now()-interval '5 minutes' then raise exception 'FAWZ_SCHEDULE_REQUIRED' using errcode='22023'; end if;
    if nullif(btrim(v_match.venue),'') is null then raise exception 'FAWZ_VENUE_REQUIRED' using errcode='22023'; end if;
  end if;
  if p_to_status='live' and v_tournament.status::text<>'in_progress' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  if p_to_status in ('postponed','cancelled') and nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if p_current_minute is not null and p_current_minute<0 then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;

  update public.tournament_matches
  set status=p_to_status,
      is_live=(p_to_status='live'),
      status_reason=case when p_to_status in ('postponed','cancelled') then btrim(p_reason) else null end,
      minute=case when p_to_status='live' then coalesce(p_current_minute,0) else minute end,
      current_period=case when p_to_status='live' then nullif(btrim(p_current_period),'') else current_period end,
      version=version+1
  where id=p_match_id returning * into v_match;
  return v_match;
end;
$$;

create or replace function private.apply_match_result(
  p_match_id uuid,
  p_expected_version bigint,
  p_result_payload jsonb,
  p_reason text,
  p_is_correction boolean
)
returns public.tournament_matches
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_match public.tournament_matches;
  v_tournament public.tournaments;
  v_derived jsonb;
  v_winner uuid;
  v_old jsonb;
  v_revision integer;
  v_dependent_count bigint;
begin
  v_actor := private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  select * into v_tournament from public.tournaments where id=v_match.tournament_id for update;
  if v_match.participant_a_id is null or v_match.participant_b_id is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if p_is_correction then
    if v_match.status<>'completed' or nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
    if v_tournament.status::text='completed' and v_match.stage<>'final' then raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000'; end if;
  elsif v_match.status not in ('scheduled','live') then
    raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023';
  end if;
  if private.dependent_match_started(v_match.id) then raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000'; end if;

  v_derived := private.derive_match_result(v_match.stage,v_tournament.rules_code,p_result_payload);
  v_winner := case v_derived->>'winner_side'
    when 'home' then v_match.participant_a_id when 'away' then v_match.participant_b_id else null end;
  select count(*) into v_dependent_count from public.tournament_matches
  where source_a_match_id=v_match.id or source_b_match_id=v_match.id;
  if v_dependent_count>0 and v_winner is null then raise exception 'FAWZ_TIE_REQUIRES_RESOLUTION' using errcode='22023'; end if;

  v_old := v_match.result_payload;
  v_revision := v_match.result_revision+1;
  update public.tournament_matches
  set result_payload=p_result_payload,
      result_revision=v_revision,
      score_a=v_derived->>'home', score_b=v_derived->>'away',
      sets=coalesce(v_derived->'sets','[]'::jsonb),
      home_sets=nullif(v_derived->>'home_sets','')::smallint,
      away_sets=nullif(v_derived->>'away_sets','')::smallint,
      winner_id=v_winner,status='completed',is_live=false,completed_at=now(),
      status_reason=null,version=version+1
  where id=v_match.id returning * into v_match;

  insert into public.match_result_history(
    match_id,tournament_id,revision,old_result,new_result,reason,acted_by
  ) values(
    v_match.id,v_match.tournament_id,v_revision,v_old,p_result_payload,
    case when p_is_correction then btrim(p_reason) else 'result_submitted' end,v_actor
  );

  update public.tournament_matches set participant_a_id=v_winner,version=version+1
  where source_a_match_id=v_match.id and participant_a_id is distinct from v_winner;
  update public.tournament_matches set participant_b_id=v_winner,version=version+1
  where source_b_match_id=v_match.id and participant_b_id is distinct from v_winner;

  if p_is_correction and v_tournament.status::text='completed' and v_match.stage='final' then
    delete from public.tournament_awards
    where tournament_id=v_match.tournament_id and award_type in ('champion','runner_up','first_place','second_place');
    insert into public.tournament_awards(tournament_id,award_type,team_id,label_en,label_ar)
    values
      (v_match.tournament_id,'champion',v_winner,'Champion','البطل'),
      (v_match.tournament_id,'runner_up',case when v_winner=v_match.participant_a_id then v_match.participant_b_id else v_match.participant_a_id end,'Runner-up','الوصيف');
  end if;
  return v_match;
end;
$$;
revoke all on function private.apply_match_result(uuid,bigint,jsonb,text,boolean) from public,anon,authenticated;

create or replace function public.admin_submit_match_result(
  p_match_id uuid,p_expected_version bigint,p_result_payload jsonb
)
returns public.tournament_matches language sql security definer set search_path=''
as $$ select private.apply_match_result($1,$2,$3,null,false); $$;

create or replace function public.admin_correct_match_result(
  p_match_id uuid,p_expected_version bigint,p_result_payload jsonb,p_reason text
)
returns public.tournament_matches language sql security definer set search_path=''
as $$ select private.apply_match_result($1,$2,$3,$4,true); $$;

create or replace function public.admin_rollback_match_result(
  p_match_id uuid,p_expected_version bigint,p_reason text
)
returns public.tournament_matches
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_match public.tournament_matches; v_tournament public.tournaments; v_old jsonb; v_revision integer;
begin
  v_actor:=private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  select * into v_tournament from public.tournaments where id=v_match.tournament_id for update;
  if v_match.status<>'completed' or nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  if v_tournament.status::text='completed' then raise exception 'FAWZ_FINAL_NOT_READY' using errcode='55000'; end if;
  if private.dependent_match_started(v_match.id) then raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000'; end if;
  v_old:=v_match.result_payload; v_revision:=v_match.result_revision+1;
  update public.tournament_matches
  set result_payload=null,result_revision=v_revision,winner_id=null,score_a=null,score_b=null,
      sets='[]'::jsonb,home_sets=null,away_sets=null,completed_at=null,is_live=false,
      status=case when scheduled_at is not null and nullif(btrim(venue),'') is not null then 'scheduled' else 'draft' end,
      status_reason=btrim(p_reason),version=version+1
  where id=v_match.id returning * into v_match;
  insert into public.match_result_history(match_id,tournament_id,revision,old_result,new_result,reason,acted_by)
  values(v_match.id,v_match.tournament_id,v_revision,v_old,jsonb_build_object('rolled_back',true),btrim(p_reason),v_actor);
  update public.tournament_matches set participant_a_id=null,version=version+1 where source_a_match_id=v_match.id;
  update public.tournament_matches set participant_b_id=null,version=version+1 where source_b_match_id=v_match.id;
  return v_match;
end;
$$;

create or replace function public.admin_upsert_match_event(
  p_match_id uuid,p_expected_version bigint,p_event_id uuid,p_event jsonb
)
returns public.match_events
language plpgsql security definer set search_path=''
as $$
declare v_match public.tournament_matches; v_event public.match_events; v_team uuid; v_user uuid; v_minute integer; v_unknown boolean;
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
  if v_team is not null and v_team not in (v_match.participant_a_id,v_match.participant_b_id) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
  if v_user is not null and not exists(select 1 from public.tournament_participants p where p.tournament_id=v_match.tournament_id and p.user_id=v_user and (v_team is null or p.team_id=v_team)) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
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

create or replace function public.admin_delete_match_event(
  p_match_id uuid,p_expected_version bigint,p_event_id uuid
)
returns void
language plpgsql security definer set search_path=''
as $$
declare v_match public.tournament_matches;
begin
  perform private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_match.status not in ('scheduled','live') then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  delete from public.match_events where id=p_event_id and match_id=p_match_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  update public.tournament_matches set version=version+1 where id=p_match_id;
end;
$$;

create or replace function public.admin_publish_match_lineup(
  p_match_id uuid,p_team_id uuid,p_expected_version bigint,p_entries jsonb
)
returns public.match_lineup_publications
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_match public.tournament_matches; v_team public.tournament_teams;
  v_header public.match_lineup_publications; v_entry jsonb; v_unknown boolean;
  v_participant public.tournament_participants; v_seen uuid[]:=array[]::uuid[];
begin
  v_actor:=private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.status in ('live','completed') then raise exception 'FAWZ_LINEUP_LOCKED' using errcode='55000'; end if;
  if p_team_id not in (v_match.participant_a_id,v_match.participant_b_id) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
  select * into v_team from public.tournament_teams where id=p_team_id and tournament_id=v_match.tournament_id;
  if not found or jsonb_typeof(p_entries)<>'array' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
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
    if v_unknown or v_entry->>'role' not in ('starter','substitute','coach','manager') then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    if (v_entry->>'participant_id')::uuid=any(v_seen) then raise exception 'FAWZ_CONFLICT' using errcode='23505'; end if;
    select * into v_participant from public.tournament_participants
    where id=(v_entry->>'participant_id')::uuid and tournament_id=v_match.tournament_id and team_id=p_team_id;
    if not found then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
    v_seen:=array_append(v_seen,v_participant.id);
    insert into public.match_lineups(match_id,tournament_id,team_id,participant_id,lineup_role,is_captain,position,shirt_number)
    values(p_match_id,v_match.tournament_id,p_team_id,v_participant.id,v_entry->>'role',v_participant.user_id=v_team.captain_user_id,
      nullif(btrim(v_entry->>'position'),''),nullif(v_entry->>'shirt_number','')::integer);
  end loop;
  return v_header;
end;
$$;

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
  update public.tournaments set version=version+1 where id=p_tournament_id;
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

create or replace function public.admin_delete_unplayed_match(p_match_id uuid,p_expected_version bigint)
returns void
language plpgsql security definer set search_path=''
as $$
declare v_match public.tournament_matches;
begin
  perform private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_match.status not in ('draft','scheduled','postponed','cancelled') or v_match.result_payload is not null
     or exists(select 1 from public.tournament_matches where source_a_match_id=v_match.id or source_b_match_id=v_match.id)
     or exists(select 1 from public.match_events where match_id=v_match.id)
     or exists(select 1 from public.match_attendance where match_id=v_match.id)
     or exists(select 1 from public.match_lineup_publications where match_id=v_match.id) then
    raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000';
  end if;
  delete from public.tournament_matches where id=v_match.id;
  update public.tournaments set version=version+1 where id=v_match.tournament_id;
end;
$$;

create or replace function public.admin_finalize_tournament(
  p_tournament_id uuid,p_expected_version bigint,p_reason text
)
returns public.tournaments
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_tournament public.tournaments; v_final public.tournament_matches;
  v_champion uuid; v_runner_up uuid;
begin
  v_actor:=private.require_admin();
  select * into v_tournament from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_tournament.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id and status not in ('completed','cancelled')) then raise exception 'FAWZ_FINAL_NOT_READY' using errcode='55000'; end if;

  if v_tournament.rules_code='manual_ranked_event' then
    select team_id into v_champion from public.tournament_rankings where tournament_id=p_tournament_id order by revision desc,rank limit 1;
    select team_id into v_runner_up from public.tournament_rankings where tournament_id=p_tournament_id order by revision desc,rank offset 1 limit 1;
  else
    select * into v_final from public.tournament_matches
    where tournament_id=p_tournament_id and stage='final' and status='completed' and winner_id is not null
    order by round desc,match_order desc limit 1;
    if not found then raise exception 'FAWZ_FINAL_NOT_READY' using errcode='55000'; end if;
    v_champion:=v_final.winner_id;
    v_runner_up:=case when v_champion=v_final.participant_a_id then v_final.participant_b_id else v_final.participant_a_id end;
  end if;
  if v_champion is null then raise exception 'FAWZ_FINAL_NOT_READY' using errcode='55000'; end if;
  delete from public.tournament_awards where tournament_id=p_tournament_id and award_type in ('champion','runner_up','first_place','second_place');
  insert into public.tournament_awards(tournament_id,award_type,team_id,label_en,label_ar,note)
  values(p_tournament_id,'champion',v_champion,'Champion','البطل',btrim(p_reason));
  if v_runner_up is not null then
    insert into public.tournament_awards(tournament_id,award_type,team_id,label_en,label_ar,note)
    values(p_tournament_id,'runner_up',v_runner_up,'Runner-up','الوصيف',btrim(p_reason));
  end if;
  update public.tournaments set status='completed'::public.tournament_status,registration_open=false,roster_locked=true,version=version+1
  where id=p_tournament_id returning * into v_tournament;
  return v_tournament;
end;
$$;

-- Public safe lineup projection; profile contact fields are never selected.
create or replace view public.published_match_lineups
with (security_invoker=true)
as
select
  l.id,l.match_id,l.tournament_id,l.team_id,l.participant_id,p.user_id,
  l.lineup_role as role,l.position,l.shirt_number,l.is_captain,
  pr.full_name_ar as display_name_ar,pr.full_name_en as display_name_en,pr.avatar_url,
  h.published_at,h.version
from public.match_lineups l
join public.match_lineup_publications h
  on h.match_id=l.match_id and h.team_id=l.team_id
join public.tournament_participants p on p.id=l.participant_id
join public.profiles pr on pr.id=p.user_id;
revoke all on public.published_match_lineups from public,anon;
grant select on public.published_match_lineups to authenticated;

do $$
declare fn regprocedure;
begin
  foreach fn in array array[
    'public.admin_update_match_logistics(uuid,bigint,timestamptz,text,text,numeric,numeric,text)'::regprocedure,
    'public.admin_batch_update_match_logistics(uuid,jsonb)'::regprocedure,
    'public.admin_transition_match(uuid,bigint,text,text,integer,text)'::regprocedure,
    'public.admin_submit_match_result(uuid,bigint,jsonb)'::regprocedure,
    'public.admin_correct_match_result(uuid,bigint,jsonb,text)'::regprocedure,
    'public.admin_rollback_match_result(uuid,bigint,text)'::regprocedure,
    'public.admin_upsert_match_event(uuid,bigint,uuid,jsonb)'::regprocedure,
    'public.admin_delete_match_event(uuid,bigint,uuid)'::regprocedure,
    'public.admin_publish_match_lineup(uuid,uuid,bigint,jsonb)'::regprocedure,
    'public.admin_create_match(uuid,bigint,uuid,text,integer,integer,uuid,uuid)'::regprocedure,
    'public.admin_delete_unplayed_match(uuid,bigint)'::regprocedure,
    'public.admin_finalize_tournament(uuid,bigint,text)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to authenticated',fn);
  end loop;
end;
$$;

comment on function public.admin_submit_match_result(uuid,bigint,jsonb)
is 'Admin-guarded canonical result submission with history and explicit-source advancement.';
comment on view public.published_match_lineups
is 'Athlete-safe lineup projection with display-only profile fields.';
