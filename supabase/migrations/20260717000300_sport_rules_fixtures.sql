-- Versioned sport rules, deterministic fixture previews, publication and standings.

create or replace function private.assert_rule_config(p_rules_code text, p_format_meta jsonb)
returns void
language plpgsql
immutable
set search_path=''
as $$
declare v_unknown boolean;
begin
  if p_rules_code not in (
    'football_balanced_league_playoffs','padel_groups_knockout',
    'volleyball_groups_knockout','generic_knockout','generic_league',
    'manual_ranked_event'
  ) or jsonb_typeof(p_format_meta)<>'object' then
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
  end if;

  if p_rules_code='football_balanced_league_playoffs' then
    select exists(select 1 from jsonb_object_keys(p_format_meta) k
      where k not in ('team_count','league_rounds')) into v_unknown;
    if v_unknown
       or coalesce((p_format_meta->>'team_count')::integer,18)<>18
       or coalesce((p_format_meta->>'league_rounds')::integer,5)<>5 then
      raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
    end if;
  elsif p_rules_code='padel_groups_knockout' then
    select exists(select 1 from jsonb_object_keys(p_format_meta) k where k not in (
      'groups','advance_per_group','target_games','win_by','tiebreak_at',
      'tiebreak_points','deciding_set'
    )) into v_unknown;
    if v_unknown then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
  elsif p_rules_code='volleyball_groups_knockout' then
    select exists(select 1 from jsonb_object_keys(p_format_meta) k
      where k not in ('groups','advance_per_group')) into v_unknown;
    if v_unknown then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
  elsif p_rules_code in ('generic_knockout','generic_league') then
    select exists(select 1 from jsonb_object_keys(p_format_meta) k where k not in (
      'score_label','result_kind','draw_allowed','best_of','advancement_count'
    )) into v_unknown;
    if v_unknown
       or nullif(btrim(p_format_meta->>'score_label'),'') is null
       or p_format_meta->>'result_kind' not in ('aggregate','sets')
       or jsonb_typeof(p_format_meta->'draw_allowed')<>'boolean'
       or jsonb_typeof(p_format_meta->'best_of')<>'number'
       or (p_format_meta->>'best_of')::numeric<>trunc((p_format_meta->>'best_of')::numeric)
       or (p_format_meta->>'best_of')::integer<1
       or mod((p_format_meta->>'best_of')::integer,2)=0
       or jsonb_typeof(p_format_meta->'advancement_count')<>'number'
       or (p_format_meta->>'advancement_count')::numeric<>trunc((p_format_meta->>'advancement_count')::numeric)
       or (p_format_meta->>'advancement_count')::integer<0 then
      raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
    end if;
  else
    select exists(select 1 from jsonb_object_keys(p_format_meta) k
      where k not in ('score_label')) into v_unknown;
    if v_unknown then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
  end if;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
end;
$$;
revoke all on function private.assert_rule_config(text,jsonb) from public,anon,authenticated;

create or replace function private.current_team_snapshot(p_tournament_id uuid)
returns jsonb
language sql
stable
set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'team_id',tt.id,
    'entry_kind',tt.entry_kind,
    'pot',tt.pot,
    'group_id',(select min(gt.group_id::text)::uuid from public.tournament_group_teams gt where gt.team_id=tt.id),
    'team_version',tt.version,
    'roster_hash','sha256:'||encode(extensions.digest(coalesce((
      select string_agg(p.id::text||':'||coalesce(p.team_role,'')||':'||coalesce(p.position,''),',' order by p.id)
      from public.tournament_participants p where p.tournament_id=tt.tournament_id and p.team_id=tt.id
    ),''),'sha256'),'hex')
  ) order by tt.id),'[]'::jsonb)
  from public.tournament_teams tt
  where tt.tournament_id=p_tournament_id;
$$;
revoke all on function private.current_team_snapshot(uuid) from public,anon,authenticated;

create or replace function private.current_fixture_snapshot_hash(
  p_tournament_id uuid,
  p_source_standings_revision text default null
)
returns text
language sql
stable
set search_path=''
as $$
  select 'sha256:'||encode(extensions.digest(concat_ws('|',
    t.id::text,t.rules_code,t.rules_version::text,t.fixture_revision::text,
    private.current_team_snapshot(t.id)::text,coalesce(p_source_standings_revision,'')
  ),'sha256'),'hex')
  from public.tournaments t where t.id=p_tournament_id;
$$;
revoke all on function private.current_fixture_snapshot_hash(uuid,text) from public,anon,authenticated;

create or replace function private.validate_fixture_manifest(
  p_tournament_id uuid,
  p_stage text,
  p_manifest jsonb
)
returns void
language plpgsql
stable
set search_path=''
as $$
declare
  v_round jsonb; v_match jsonb; v_snapshot jsonb;
  v_key text; v_home uuid; v_away uuid; v_pair text;
  v_keys text[]:=array[]::text[]; v_pairs text[]:=array[]::text[];
  v_orders integer[]; v_key_rounds jsonb:='{}'::jsonb;
  v_round_number integer; v_unknown boolean;
begin
  if jsonb_typeof(p_manifest)<>'object' or p_manifest->>'schema_version'<>'1'
     or p_manifest->>'stage'<>p_stage
     or p_stage not in ('league','group','play_in','round_of_32','round_of_16','quarterfinal','semifinal','final','manual')
     or jsonb_typeof(p_manifest->'team_snapshot')<>'array'
     or jsonb_typeof(p_manifest->'rounds')<>'array'
     or jsonb_array_length(p_manifest->'rounds')=0 then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  select exists(select 1 from jsonb_object_keys(p_manifest) k where k not in (
    'schema_version','stage','algorithm','source_standings_revision','team_snapshot','rounds'
  )) into v_unknown;
  if v_unknown or nullif(btrim(p_manifest->>'algorithm'),'') is null then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  v_snapshot:=private.current_team_snapshot(p_tournament_id);
  if p_manifest->'team_snapshot'<>v_snapshot then
    raise exception 'FAWZ_STALE_VERSION' using errcode='40001';
  end if;
  if (select count(*) from jsonb_array_elements(v_snapshot))<>(
    select count(distinct value->>'team_id') from jsonb_array_elements(v_snapshot)
  ) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;

  for v_round in select value from jsonb_array_elements(p_manifest->'rounds') order by (value->>'round')::integer loop
    if jsonb_typeof(v_round)<>'object' or jsonb_typeof(v_round->'matches')<>'array' then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    v_round_number:=(v_round->>'round')::integer;
    if v_round_number<1 then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    v_orders:=array[]::integer[];
    for v_match in select value from jsonb_array_elements(v_round->'matches') order by (value->>'order')::integer loop
      if jsonb_typeof(v_match)<>'object' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
      select exists(select 1 from jsonb_object_keys(v_match) k where k not in (
        'fixture_key','order','home_team_id','away_team_id','source_a_key','source_b_key','best_of'
      )) into v_unknown;
      v_key:=nullif(btrim(v_match->>'fixture_key'),'');
      if v_unknown or v_key is null or v_key=any(v_keys)
         or (v_match->>'order')::integer<1 or (v_match->>'order')::integer=any(v_orders)
         or (v_match->>'best_of')::integer<1 or mod((v_match->>'best_of')::integer,2)=0
         or ((case when v_match ? 'home_team_id' then 1 else 0 end)+(case when v_match ? 'source_a_key' then 1 else 0 end))<>1
         or ((case when v_match ? 'away_team_id' then 1 else 0 end)+(case when v_match ? 'source_b_key' then 1 else 0 end))<>1 then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      if v_match ? 'source_a_key' and (
        not (v_key_rounds ? (v_match->>'source_a_key'))
        or (v_key_rounds->>(v_match->>'source_a_key'))::integer>=v_round_number
      ) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
      if v_match ? 'source_b_key' and (
        not (v_key_rounds ? (v_match->>'source_b_key'))
        or (v_key_rounds->>(v_match->>'source_b_key'))::integer>=v_round_number
      ) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
      if v_match ? 'home_team_id' then
        v_home:=(v_match->>'home_team_id')::uuid;
        if not exists(select 1 from jsonb_array_elements(v_snapshot) s where (s->>'team_id')::uuid=v_home) then
          raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503';
        end if;
      else v_home:=null; end if;
      if v_match ? 'away_team_id' then
        v_away:=(v_match->>'away_team_id')::uuid;
        if not exists(select 1 from jsonb_array_elements(v_snapshot) s where (s->>'team_id')::uuid=v_away) then
          raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503';
        end if;
      else v_away:=null; end if;
      if v_home is not null and v_away is not null then
        if v_home=v_away then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
        v_pair:=least(v_home::text,v_away::text)||'|'||greatest(v_home::text,v_away::text);
        if v_pair=any(v_pairs) then raise exception 'FAWZ_CONFLICT' using errcode='23505'; end if;
        v_pairs:=array_append(v_pairs,v_pair);
      end if;
      v_orders:=array_append(v_orders,(v_match->>'order')::integer);
      v_keys:=array_append(v_keys,v_key);
      v_key_rounds:=v_key_rounds||jsonb_build_object(v_key,v_round_number);
    end loop;
  end loop;
exception when invalid_text_representation or numeric_value_out_of_range or null_value_not_allowed then
  raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;
revoke all on function private.validate_fixture_manifest(uuid,text,jsonb) from public,anon,authenticated;

create or replace function private.generate_football_manifest(p_tournament_id uuid,p_seed text)
returns table(manifest jsonb,fairness jsonb)
language plpgsql
stable
set search_path=''
as $$
declare
  v_candidate integer; v_round integer; v_i integer;
  v_rotation uuid[]; v_home uuid; v_away uuid;
  v_rounds jsonb; v_matches jsonb; v_candidate_manifest jsonb;
  v_spread numeric; v_deviation numeric;
  v_best_spread numeric; v_best_deviation numeric; v_best_candidate integer;
  v_snapshot jsonb:=private.current_team_snapshot(p_tournament_id);
begin
  if (select count(*) from public.tournament_teams where tournament_id=p_tournament_id)<>18
     or exists(select 1 from public.tournament_teams where tournament_id=p_tournament_id and (not is_locked or pot is null or pot<1)) then
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
  end if;
  for v_candidate in 0..255 loop
    select array_agg(id order by encode(extensions.digest(p_seed||':'||v_candidate||':'||id::text,'sha256'),'hex'))
      into v_rotation from public.tournament_teams where tournament_id=p_tournament_id;
    v_rounds:='[]'::jsonb;
    for v_round in 1..5 loop
      v_matches:='[]'::jsonb;
      for v_i in 1..9 loop
        v_home:=v_rotation[v_i]; v_away:=v_rotation[19-v_i];
        if mod(v_round+v_i,2)=0 then v_home:=v_rotation[19-v_i]; v_away:=v_rotation[v_i]; end if;
        v_matches:=v_matches||jsonb_build_array(jsonb_build_object(
          'fixture_key',format('league-r%s-m%s',v_round,v_i),'order',v_i,
          'home_team_id',v_home,'away_team_id',v_away,'best_of',1
        ));
      end loop;
      v_rounds:=v_rounds||jsonb_build_array(jsonb_build_object('round',v_round,'matches',v_matches));
      v_rotation:=array[v_rotation[1],v_rotation[18]]||v_rotation[2:17];
    end loop;
    v_candidate_manifest:=jsonb_build_object(
      'schema_version',1,'stage','league','algorithm','football_circle_v1',
      'source_standings_revision',null,'team_snapshot',v_snapshot,'rounds',v_rounds
    );
    with pairs as (
      select (m->>'home_team_id')::uuid team_id,(m->>'away_team_id')::uuid opponent_id
      from jsonb_array_elements(v_rounds) r cross join lateral jsonb_array_elements(r->'matches') m
      union all
      select (m->>'away_team_id')::uuid,(m->>'home_team_id')::uuid
      from jsonb_array_elements(v_rounds) r cross join lateral jsonb_array_elements(r->'matches') m
    ), avgs as (
      select p.team_id,avg(o.pot::numeric) avg_pot from pairs p join public.tournament_teams o on o.id=p.opponent_id group by p.team_id
    ), field as (select avg(pot::numeric) field_avg from public.tournament_teams where tournament_id=p_tournament_id)
    select max(avg_pot)-min(avg_pot),sum(abs(avg_pot-field_avg)) into v_spread,v_deviation from avgs cross join field;
    if v_best_candidate is null or v_spread<v_best_spread
       or (v_spread=v_best_spread and v_deviation<v_best_deviation) then
      manifest:=v_candidate_manifest; v_best_spread:=v_spread; v_best_deviation:=v_deviation; v_best_candidate:=v_candidate;
    end if;
  end loop;
  fairness:=jsonb_build_object(
    'candidate_count',256,'winning_candidate',v_best_candidate,
    'max_average_opponent_pot_spread',v_best_spread,
    'proportional_pot_deviation_proxy',v_best_deviation
  );
  return next;
end;
$$;
revoke all on function private.generate_football_manifest(uuid,text) from public,anon,authenticated;

create or replace function private.generate_group_manifest(p_tournament_id uuid,p_rules_code text)
returns jsonb
language plpgsql
stable
set search_path=''
as $$
declare v_snapshot jsonb:=private.current_team_snapshot(p_tournament_id); v_matches jsonb:='[]'::jsonb; v_order integer:=0; r record;
begin
  if not exists(select 1 from public.tournament_groups where tournament_id=p_tournament_id)
     or exists(select 1 from public.tournament_teams tt where tt.tournament_id=p_tournament_id and not exists(
       select 1 from public.tournament_group_teams gt join public.tournament_groups g on g.id=gt.group_id
       where gt.team_id=tt.id and g.tournament_id=p_tournament_id
     )) then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
  for r in
    select g.id group_id,a.team_id home_id,b.team_id away_id
    from public.tournament_groups g
    join public.tournament_group_teams a on a.group_id=g.id
    join public.tournament_group_teams b on b.group_id=g.id and a.team_id<b.team_id
    where g.tournament_id=p_tournament_id order by g.sort_order,a.team_id,b.team_id
  loop
    v_order:=v_order+1;
    v_matches:=v_matches||jsonb_build_array(jsonb_build_object(
      'fixture_key',format('group-%s-m%s',replace(r.group_id::text,'-',''),v_order),
      'order',v_order,'home_team_id',r.home_id,'away_team_id',r.away_id,'best_of',1
    ));
  end loop;
  if v_order=0 then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
  return jsonb_build_object(
    'schema_version',1,'stage','group','algorithm',p_rules_code||'_round_robin_v1',
    'source_standings_revision',null,'team_snapshot',v_snapshot,
    'rounds',jsonb_build_array(jsonb_build_object('round',1,'matches',v_matches))
  );
end;
$$;
revoke all on function private.generate_group_manifest(uuid,text) from public,anon,authenticated;

create or replace function public.admin_create_tournament(p_tournament jsonb,p_rules_code text,p_format_meta jsonb)
returns public.tournaments
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_unknown boolean; v_tournament public.tournaments;
begin
  v_actor:=private.require_admin();
  if jsonb_typeof(p_tournament)<>'object' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select exists(select 1 from jsonb_object_keys(p_tournament) k where k not in (
    'name_ar','name_en','description_ar','description_en','sport_id','format','max_teams','team_size',
    'squad_min','squad_max','allow_free_agent','registration_deadline','starts_on','ends_on',
    'default_venue','default_venue_address','default_venue_lat','default_venue_lng','cover_emoji','banner_url'
  )) into v_unknown;
  if v_unknown or (nullif(btrim(p_tournament->>'name_ar'),'') is null and nullif(btrim(p_tournament->>'name_en'),'') is null)
     or p_tournament->>'format' not in ('solo','team','1v1','fitness') then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  perform private.assert_rule_config(p_rules_code,p_format_meta);
  insert into public.tournaments(
    name_ar,name_en,description_ar,description_en,sport_id,format,max_teams,team_size,squad_min,squad_max,
    allow_free_agent,registration_deadline,starts_on,ends_on,default_venue,default_venue_address,
    default_venue_lat,default_venue_lng,cover_emoji,banner_url,rules_code,rules_version,format_meta,status,version
  ) values(
    nullif(btrim(p_tournament->>'name_ar'),''),nullif(btrim(p_tournament->>'name_en'),''),
    nullif(btrim(p_tournament->>'description_ar'),''),nullif(btrim(p_tournament->>'description_en'),''),
    nullif(p_tournament->>'sport_id','')::uuid,(p_tournament->>'format')::public.tournament_format,
    nullif(p_tournament->>'max_teams','')::integer,nullif(p_tournament->>'team_size','')::integer,
    nullif(p_tournament->>'squad_min','')::integer,nullif(p_tournament->>'squad_max','')::integer,
    coalesce((p_tournament->>'allow_free_agent')::boolean,false),nullif(p_tournament->>'registration_deadline','')::timestamptz,
    nullif(p_tournament->>'starts_on','')::date,nullif(p_tournament->>'ends_on','')::date,
    nullif(btrim(p_tournament->>'default_venue'),''),nullif(btrim(p_tournament->>'default_venue_address'),''),
    nullif(p_tournament->>'default_venue_lat','')::numeric,nullif(p_tournament->>'default_venue_lng','')::numeric,
    nullif(btrim(p_tournament->>'cover_emoji'),''),nullif(btrim(p_tournament->>'banner_url'),''),
    p_rules_code,1,p_format_meta,'upcoming',1
  ) returning * into v_tournament;
  return v_tournament;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

create or replace function public.admin_update_tournament_settings(p_tournament_id uuid,p_expected_version bigint,p_patch jsonb)
returns public.tournaments
language plpgsql security definer set search_path=''
as $$
declare v_t public.tournaments; v_unknown boolean;
begin
  perform private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if jsonb_typeof(p_patch)<>'object' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  select exists(select 1 from jsonb_object_keys(p_patch) k where k not in (
    'name_ar','name_en','description_ar','description_en','max_teams','team_size','squad_min','squad_max',
    'allow_free_agent','registration_deadline','starts_on','ends_on','default_venue','default_venue_address',
    'default_venue_lat','default_venue_lng','cover_emoji','banner_url','registration_open'
  )) into v_unknown;
  if v_unknown then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  update public.tournaments set
    name_ar=case when p_patch?'name_ar' then nullif(btrim(p_patch->>'name_ar'),'') else name_ar end,
    name_en=case when p_patch?'name_en' then nullif(btrim(p_patch->>'name_en'),'') else name_en end,
    description_ar=case when p_patch?'description_ar' then nullif(btrim(p_patch->>'description_ar'),'') else description_ar end,
    description_en=case when p_patch?'description_en' then nullif(btrim(p_patch->>'description_en'),'') else description_en end,
    max_teams=case when p_patch?'max_teams' then nullif(p_patch->>'max_teams','')::integer else max_teams end,
    team_size=case when p_patch?'team_size' then nullif(p_patch->>'team_size','')::integer else team_size end,
    squad_min=case when p_patch?'squad_min' then nullif(p_patch->>'squad_min','')::integer else squad_min end,
    squad_max=case when p_patch?'squad_max' then nullif(p_patch->>'squad_max','')::integer else squad_max end,
    allow_free_agent=case when p_patch?'allow_free_agent' then (p_patch->>'allow_free_agent')::boolean else allow_free_agent end,
    registration_deadline=case when p_patch?'registration_deadline' then nullif(p_patch->>'registration_deadline','')::timestamptz else registration_deadline end,
    starts_on=case when p_patch?'starts_on' then nullif(p_patch->>'starts_on','')::date else starts_on end,
    ends_on=case when p_patch?'ends_on' then nullif(p_patch->>'ends_on','')::date else ends_on end,
    default_venue=case when p_patch?'default_venue' then nullif(btrim(p_patch->>'default_venue'),'') else default_venue end,
    default_venue_address=case when p_patch?'default_venue_address' then nullif(btrim(p_patch->>'default_venue_address'),'') else default_venue_address end,
    default_venue_lat=case when p_patch?'default_venue_lat' then nullif(p_patch->>'default_venue_lat','')::numeric else default_venue_lat end,
    default_venue_lng=case when p_patch?'default_venue_lng' then nullif(p_patch->>'default_venue_lng','')::numeric else default_venue_lng end,
    cover_emoji=case when p_patch?'cover_emoji' then nullif(btrim(p_patch->>'cover_emoji'),'') else cover_emoji end,
    banner_url=case when p_patch?'banner_url' then nullif(btrim(p_patch->>'banner_url'),'') else banner_url end,
    registration_open=case when p_patch?'registration_open' then (p_patch->>'registration_open')::boolean else registration_open end,
    version=version+1
  where id=p_tournament_id returning * into v_t;
  return v_t;
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

create or replace function public.admin_set_tournament_rules(
  p_tournament_id uuid,p_expected_version bigint,p_rules_code text,p_format_meta jsonb
)
returns public.tournaments
language plpgsql security definer set search_path=''
as $$
declare v_t public.tournaments;
begin
  perform private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id and status in ('live','completed')) then
    raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000';
  end if;
  perform private.assert_rule_config(p_rules_code,p_format_meta);
  update public.tournaments set rules_code=p_rules_code,rules_version=1,format_meta=p_format_meta,version=version+1
  where id=p_tournament_id returning * into v_t;
  return v_t;
end;
$$;

create or replace function public.admin_set_team_pots(p_tournament_id uuid,p_expected_version bigint,p_assignments jsonb)
returns setof public.tournament_teams
language plpgsql security definer set search_path=''
as $$
declare v_t public.tournaments; v_item jsonb; v_seen uuid[]:=array[]::uuid[]; v_team_id uuid; v_pot integer; v_unknown boolean;
begin
  perform private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.rules_code<>'football_balanced_league_playoffs' or jsonb_typeof(p_assignments)<>'array'
     or exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id and fixture_draw_id is not null) then
    raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023';
  end if;
  if jsonb_array_length(p_assignments)<>(select count(*) from public.tournament_teams where tournament_id=p_tournament_id) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_assignments) order by value->>'team_id' loop
    select exists(select 1 from jsonb_object_keys(v_item) k where k not in ('team_id','pot')) into v_unknown;
    v_team_id:=(v_item->>'team_id')::uuid; v_pot:=(v_item->>'pot')::integer;
    if v_unknown or v_team_id=any(v_seen) or v_pot<1 or v_pot>18
       or not exists(select 1 from public.tournament_teams where id=v_team_id and tournament_id=p_tournament_id) then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    update public.tournament_teams set pot=v_pot,version=version+1 where id=v_team_id;
    v_seen:=array_append(v_seen,v_team_id);
  end loop;
  update public.tournaments set version=version+1 where id=p_tournament_id;
  return query select * from public.tournament_teams where tournament_id=p_tournament_id order by id;
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

create or replace function public.admin_set_groups(p_tournament_id uuid,p_expected_version bigint,p_groups jsonb)
returns setof public.tournament_groups
language plpgsql security definer set search_path=''
as $$
declare v_t public.tournaments; v_group jsonb; v_team jsonb; v_group_id uuid; v_seen uuid[]:=array[]::uuid[]; v_team_id uuid; v_order integer:=0; v_unknown boolean;
begin
  perform private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.rules_code not in ('padel_groups_knockout','volleyball_groups_knockout') or jsonb_typeof(p_groups)<>'array'
     or exists(select 1 from public.tournament_matches where tournament_id=p_tournament_id and fixture_draw_id is not null) then
    raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023';
  end if;
  delete from public.tournament_group_teams where group_id in (select id from public.tournament_groups where tournament_id=p_tournament_id);
  delete from public.tournament_groups where tournament_id=p_tournament_id;
  for v_group in select value from jsonb_array_elements(p_groups) loop
    select exists(select 1 from jsonb_object_keys(v_group) k where k not in ('name','team_ids')) into v_unknown;
    if v_unknown or nullif(btrim(v_group->>'name'),'') is null or jsonb_typeof(v_group->'team_ids')<>'array' then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    v_order:=v_order+1;
    insert into public.tournament_groups(tournament_id,name,sort_order) values(p_tournament_id,btrim(v_group->>'name'),v_order) returning id into v_group_id;
    for v_team in select value from jsonb_array_elements(v_group->'team_ids') loop
      v_team_id:=(v_team#>>'{}')::uuid;
      if v_team_id=any(v_seen) or not exists(select 1 from public.tournament_teams where id=v_team_id and tournament_id=p_tournament_id) then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      insert into public.tournament_group_teams(group_id,team_id) values(v_group_id,v_team_id);
      v_seen:=array_append(v_seen,v_team_id);
    end loop;
  end loop;
  if cardinality(v_seen)<>(select count(*) from public.tournament_teams where tournament_id=p_tournament_id) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  update public.tournaments set version=version+1 where id=p_tournament_id;
  return query select * from public.tournament_groups where tournament_id=p_tournament_id order by sort_order;
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

create or replace function public.admin_preview_fixtures(
  p_tournament_id uuid,p_stage text,p_random_seed text,p_idempotency_key uuid,p_manual_manifest jsonb default null
)
returns public.fixture_draws
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_t public.tournaments; v_draw public.fixture_draws;
  v_manifest jsonb; v_fairness jsonb:='{}'::jsonb; v_revision integer; v_source_revision text;
begin
  v_actor:=private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.assert_rule_config(v_t.rules_code,v_t.format_meta);
  select * into v_draw from public.fixture_draws where tournament_id=p_tournament_id and idempotency_key=p_idempotency_key;
  if found then return v_draw; end if;
  if nullif(btrim(p_random_seed),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;

  if p_manual_manifest is not null then
    v_manifest:=p_manual_manifest;
  elsif v_t.rules_code='football_balanced_league_playoffs' and p_stage='league' then
    select f.manifest,f.fairness into v_manifest,v_fairness from private.generate_football_manifest(p_tournament_id,p_random_seed) f;
  elsif v_t.rules_code in ('padel_groups_knockout','volleyball_groups_knockout') and p_stage='group' then
    v_manifest:=private.generate_group_manifest(p_tournament_id,v_t.rules_code);
  else
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
  end if;
  perform private.validate_fixture_manifest(p_tournament_id,p_stage,v_manifest);
  v_source_revision:=nullif(v_manifest->>'source_standings_revision','');
  select coalesce(max(revision),0)+1 into v_revision from public.fixture_draws where tournament_id=p_tournament_id;
  insert into public.fixture_draws(
    tournament_id,revision,idempotency_key,algorithm_version,random_seed,team_snapshot_hash,
    source_standings_revision,fixture_manifest,fairness_summary,created_by,status
  ) values(
    p_tournament_id,v_revision,p_idempotency_key,v_manifest->>'algorithm',btrim(p_random_seed),
    private.current_fixture_snapshot_hash(p_tournament_id,v_source_revision),v_source_revision,
    v_manifest,v_fairness,v_actor,'draft'
  ) returning * into v_draw;
  return v_draw;
end;
$$;

create or replace function public.admin_publish_fixture_draw(p_fixture_draw_id uuid,p_expected_tournament_version bigint)
returns integer
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_draw public.fixture_draws; v_t public.tournaments; v_round jsonb; v_match jsonb;
  v_source_a uuid; v_source_b uuid; v_home uuid; v_away uuid; v_group uuid; v_count integer:=0;
begin
  v_actor:=private.require_admin();
  select * into v_draw from public.fixture_draws where id=p_fixture_draw_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_t from public.tournaments where id=v_draw.tournament_id for update;
  if v_t.version<>p_expected_tournament_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_draw.status='published' then return (select count(*)::integer from public.tournament_matches where fixture_draw_id=v_draw.id); end if;
  if v_draw.status<>'draft' then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  if v_draw.team_snapshot_hash<>private.current_fixture_snapshot_hash(v_draw.tournament_id,v_draw.source_standings_revision) then
    update public.fixture_draws set status='superseded',superseded_at=now(),superseded_by=v_actor,
      superseded_reason='Fixture inputs changed after preview',superseded_code='STALE_SNAPSHOT' where id=v_draw.id;
    return 0;
  end if;
  perform private.validate_fixture_manifest(v_draw.tournament_id,v_draw.fixture_manifest->>'stage',v_draw.fixture_manifest);
  for v_round in select value from jsonb_array_elements(v_draw.fixture_manifest->'rounds') order by (value->>'round')::integer loop
    for v_match in select value from jsonb_array_elements(v_round->'matches') order by (value->>'order')::integer loop
      v_home:=nullif(v_match->>'home_team_id','')::uuid; v_away:=nullif(v_match->>'away_team_id','')::uuid;
      v_source_a:=null; v_source_b:=null; v_group:=null;
      if v_match ? 'source_a_key' then select id into v_source_a from public.tournament_matches where fixture_draw_id=v_draw.id and fixture_key=v_match->>'source_a_key'; end if;
      if v_match ? 'source_b_key' then select id into v_source_b from public.tournament_matches where fixture_draw_id=v_draw.id and fixture_key=v_match->>'source_b_key'; end if;
      if v_draw.fixture_manifest->>'stage'='group' and v_home is not null and v_away is not null then
        select g.id into v_group from public.tournament_groups g
        join public.tournament_group_teams a on a.group_id=g.id and a.team_id=v_home
        join public.tournament_group_teams b on b.group_id=g.id and b.team_id=v_away
        where g.tournament_id=v_draw.tournament_id;
        if v_group is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='23503'; end if;
      end if;
      insert into public.tournament_matches(
        tournament_id,sport_id,group_id,stage,round,match_order,participant_a_id,participant_b_id,
        source_a_match_id,source_b_match_id,participant_a_type,status,is_live,best_of,fixture_draw_id,fixture_key
      ) values(
        v_draw.tournament_id,v_t.sport_id,v_group,v_draw.fixture_manifest->>'stage',(v_round->>'round')::integer,
        (v_match->>'order')::integer,v_home,v_away,v_source_a,v_source_b,'team','draft',false,
        (v_match->>'best_of')::integer,v_draw.id,v_match->>'fixture_key'
      ) on conflict(fixture_draw_id,fixture_key) do nothing;
      if found then v_count:=v_count+1; end if;
    end loop;
  end loop;
  update public.fixture_draws set status='published',published_at=now() where id=v_draw.id;
  update public.tournaments set fixture_revision=fixture_revision+1,fixtures_published_at=now(),version=version+1 where id=v_draw.tournament_id;
  return v_count;
end;
$$;

create or replace function public.admin_reset_unstarted_fixtures(
  p_tournament_id uuid,p_expected_version bigint,p_stage text,p_reason text
)
returns integer
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_t public.tournaments; v_count integer;
begin
  v_actor:=private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if exists(select 1 from public.tournament_matches m where m.tournament_id=p_tournament_id and m.stage=p_stage and m.fixture_draw_id is not null and (
    m.status in ('live','completed') or m.result_payload is not null
    or exists(select 1 from public.match_events e where e.match_id=m.id)
    or exists(select 1 from public.match_attendance a where a.match_id=m.id)
    or exists(select 1 from public.match_lineup_publications l where l.match_id=m.id)
    or exists(select 1 from public.tournament_matches d where d.source_a_match_id=m.id or d.source_b_match_id=m.id)
  )) then raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000'; end if;
  delete from public.tournament_matches where tournament_id=p_tournament_id and stage=p_stage and fixture_draw_id is not null;
  get diagnostics v_count=row_count;
  update public.fixture_draws set status='superseded',superseded_at=now(),superseded_by=v_actor,
    superseded_reason=btrim(p_reason),superseded_code='OPERATOR_RESET'
  where tournament_id=p_tournament_id and status in ('draft','published') and fixture_manifest->>'stage'=p_stage;
  update public.tournaments set fixture_revision=fixture_revision+1,version=version+1 where id=p_tournament_id;
  return v_count;
end;
$$;

create or replace function public.get_tournament_standings(p_tournament_id uuid,p_group_id uuid default null)
returns table(
  tournament_id uuid,group_id uuid,team_id uuid,rank integer,played integer,won integer,drawn integer,lost integer,
  competition_points numeric,scored integer,conceded integer,difference integer,metrics jsonb,
  qualification_band text,tie_status text,tie_reason text,standings_revision text
)
language plpgsql security invoker set search_path=''
as $$
declare v_t public.tournaments; v_revision text; v_resolution uuid[]; v_advance integer;
begin
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  perform private.assert_rule_config(v_t.rules_code,v_t.format_meta);
  if v_t.rules_code in ('padel_groups_knockout','volleyball_groups_knockout') then
    if jsonb_typeof(v_t.format_meta->'advance_per_group')<>'number' then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
    v_advance:=(v_t.format_meta->>'advance_per_group')::integer;
  elsif v_t.rules_code in ('generic_knockout','generic_league') then v_advance:=(v_t.format_meta->>'advancement_count')::integer;
  else v_advance:=0; end if;
  select 'sha256:'||encode(extensions.digest(coalesce(string_agg(m.id::text||':'||m.result_revision::text||':'||coalesce(m.result_payload::text,''),',' order by m.id),'')||'|'||v_t.ranking_revision,'sha256'),'hex')
    into v_revision from public.tournament_matches m
    where m.tournament_id=p_tournament_id and m.status='completed' and m.stage in ('league','group') and (p_group_id is null or m.group_id=p_group_id);
  select ordered_team_ids into v_resolution from public.tournament_tiebreak_resolutions r
    where r.tournament_id=p_tournament_id and r.group_id is not distinct from p_group_id and r.standings_revision=v_revision and r.superseded_at is null
    order by r.resolution_revision desc limit 1;

  return query
  with entrants as (
    select tt.id
    from public.tournament_teams tt
    where tt.tournament_id=p_tournament_id and (p_group_id is null or exists(
      select 1 from public.tournament_group_teams gt where gt.group_id=p_group_id and gt.team_id=tt.id
    ))
  ), games as (
    select m.* from public.tournament_matches m where m.tournament_id=p_tournament_id and m.status='completed'
      and m.stage=case when p_group_id is null then 'league' else 'group' end
      and (p_group_id is null or m.group_id=p_group_id)
  ), agg as (
    select e.id team_id,
      count(g.id)::integer played,
      count(g.id) filter(where g.winner_id=e.id)::integer won,
      count(g.id) filter(where g.winner_id is null)::integer drawn,
      count(g.id) filter(where g.winner_id is not null and g.winner_id<>e.id)::integer lost,
      coalesce(sum(case when g.participant_a_id=e.id then g.score_a::integer when g.participant_b_id=e.id then g.score_b::integer else 0 end),0)::integer scored,
      coalesce(sum(case when g.participant_a_id=e.id then g.score_b::integer when g.participant_b_id=e.id then g.score_a::integer else 0 end),0)::integer conceded
    from entrants e left join games g on e.id in (g.participant_a_id,g.participant_b_id) group by e.id
  ), scored_rows as (
    select a.*,
      case when v_t.rules_code in ('football_balanced_league_playoffs','generic_league') then (a.won*3+a.drawn)::numeric else a.won::numeric end points,
      (a.scored-a.conceded)::integer diff
    from agg a
  ), tied as (
    select s.*,count(*) over(partition by s.points,s.diff,s.scored,s.won) tie_count
    from scored_rows s
  ), ranked as (
    select t.*,
      rank() over(order by t.points desc,t.diff desc,t.scored desc,t.won desc,array_position(v_resolution,t.team_id) nulls last)::integer computed_rank
    from tied t
  )
  select p_tournament_id,p_group_id,r.team_id,r.computed_rank,r.played,r.won,r.drawn,r.lost,r.points,
    r.scored,r.conceded,r.diff,
    jsonb_build_object('won',r.won,'drawn',r.drawn,'lost',r.lost,'scored',r.scored,'conceded',r.conceded),
    case
      when r.tie_count>1 and (v_resolution is null or not r.team_id=any(v_resolution)) then 'pending_tiebreak'
      when v_t.rules_code='football_balanced_league_playoffs' and r.computed_rank<=4 then 'direct_quarterfinal'
      when v_t.rules_code='football_balanced_league_playoffs' and r.computed_rank<=12 then 'play_in'
      when v_t.rules_code='football_balanced_league_playoffs' then 'eliminated'
      when v_advance>0 and r.computed_rank<=v_advance then 'qualified' else 'eliminated' end,
    case when r.tie_count>1 and (v_resolution is null or not r.team_id=any(v_resolution)) then 'requires_lot' else 'resolved' end,
    case when r.tie_count>1 and (v_resolution is null or not r.team_id=any(v_resolution)) then 'manual_lot_required' else null end,
    v_revision
  from ranked r order by r.computed_rank;
end;
$$;
revoke all on function public.get_tournament_standings(uuid,uuid) from public,anon;
grant execute on function public.get_tournament_standings(uuid,uuid) to authenticated;

create or replace function public.admin_resolve_tiebreak(
  p_tournament_id uuid,p_expected_version bigint,p_group_id uuid,p_stage text,
  p_standings_revision text,p_ordered_team_ids uuid[],p_reason text
)
returns setof public.tournament_tiebreak_resolutions
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_t public.tournaments; v_current text; v_revision integer;
begin
  v_actor:=private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if nullif(btrim(p_reason),'') is null or cardinality(p_ordered_team_ids)<2
     or cardinality(p_ordered_team_ids)<>(select count(distinct team_id) from unnest(p_ordered_team_ids) as u(team_id)) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  select standings_revision into v_current from public.get_tournament_standings(p_tournament_id,p_group_id) limit 1;
  if v_current is distinct from p_standings_revision then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if exists(select 1 from unnest(p_ordered_team_ids) as u(team_id) where not exists(
    select 1 from public.get_tournament_standings(p_tournament_id,p_group_id) s where s.team_id=u.team_id and s.tie_status='requires_lot'
  )) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  update public.tournament_tiebreak_resolutions set superseded_at=now()
    where tournament_id=p_tournament_id and group_id is not distinct from p_group_id and stage=p_stage and superseded_at is null;
  select coalesce(max(resolution_revision),0)+1 into v_revision from public.tournament_tiebreak_resolutions
    where tournament_id=p_tournament_id and group_id is not distinct from p_group_id and stage=p_stage;
  insert into public.tournament_tiebreak_resolutions(
    tournament_id,group_id,stage,standings_revision,resolution_revision,ordered_team_ids,reason,acted_by
  ) values(p_tournament_id,p_group_id,p_stage,p_standings_revision,v_revision,p_ordered_team_ids,btrim(p_reason),v_actor);
  update public.tournaments set version=version+1 where id=p_tournament_id;
  return query select * from public.tournament_tiebreak_resolutions where tournament_id=p_tournament_id and group_id is not distinct from p_group_id and stage=p_stage and resolution_revision=v_revision;
end;
$$;

create or replace function public.admin_set_rankings(
  p_tournament_id uuid,p_expected_version bigint,p_rankings jsonb,p_reason text
)
returns setof public.tournament_rankings
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_t public.tournaments; v_item jsonb; v_revision integer; v_teams uuid[]:=array[]::uuid[]; v_ranks integer[]:=array[]::integer[]; v_team uuid; v_rank integer; v_unknown boolean;
begin
  v_actor:=private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_t.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  if v_t.rules_code<>'manual_ranked_event' or jsonb_typeof(p_rankings)<>'array' or nullif(btrim(p_reason),'') is null
     or jsonb_array_length(p_rankings)<>(select count(*) from public.tournament_teams where tournament_id=p_tournament_id) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  v_revision:=v_t.ranking_revision+1;
  for v_item in select value from jsonb_array_elements(p_rankings) loop
    select exists(select 1 from jsonb_object_keys(v_item) k where k not in ('team_id','rank','metrics')) into v_unknown;
    v_team:=(v_item->>'team_id')::uuid; v_rank:=(v_item->>'rank')::integer;
    if v_unknown or v_team=any(v_teams) or v_rank=any(v_ranks) or v_rank<1 or jsonb_typeof(v_item->'metrics')<>'object'
       or not exists(select 1 from public.tournament_teams where id=v_team and tournament_id=p_tournament_id) then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
    insert into public.tournament_rankings(tournament_id,revision,team_id,rank,metrics,resolution_reason,acted_by)
    values(p_tournament_id,v_revision,v_team,v_rank,v_item->'metrics',btrim(p_reason),v_actor);
    v_teams:=array_append(v_teams,v_team); v_ranks:=array_append(v_ranks,v_rank);
  end loop;
  update public.tournaments set ranking_revision=v_revision,version=version+1 where id=p_tournament_id;
  return query select * from public.tournament_rankings where tournament_id=p_tournament_id and revision=v_revision order by rank;
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;

create or replace function private.assert_sport_result(
  p_stage text,p_rules_code text,p_format_meta jsonb,p_payload jsonb,p_derived jsonb
)
returns void
language plpgsql immutable set search_path=''
as $$
declare v_set jsonb; v_index integer:=0; v_home integer; v_away integer; v_home_wins integer:=0; v_away_wins integer:=0; v_target integer; v_win_by integer;
begin
  perform private.assert_rule_config(p_rules_code,p_format_meta);
  if p_rules_code='football_balanced_league_playoffs' then
    if p_payload->>'kind'<>'aggregate' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  elsif p_rules_code='padel_groups_knockout' then
    if p_stage in ('group','round_of_32','round_of_16','quarterfinal') then
      if p_payload->>'kind'<>'aggregate' or greatest((p_payload->>'home')::integer,(p_payload->>'away')::integer)<>9
         or (p_payload->>'home')::integer=(p_payload->>'away')::integer then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    elsif p_stage in ('semifinal','final') then
      if p_payload->>'kind'<>'sets' or jsonb_typeof(p_format_meta->'target_games')<>'number'
         or jsonb_typeof(p_format_meta->'win_by')<>'number' or jsonb_typeof(p_format_meta->'tiebreak_at')<>'number'
         or jsonb_typeof(p_format_meta->'tiebreak_points')<>'number' then raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
      if jsonb_array_length(p_payload->'sets') not between 2 and 3 or greatest((p_derived->>'home_sets')::integer,(p_derived->>'away_sets')::integer)<>2 then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
    else raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023'; end if;
  elsif p_rules_code='volleyball_groups_knockout' then
    if p_payload->>'kind'<>'sets' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    for v_set in select value from jsonb_array_elements(p_payload->'sets') loop
      v_index:=v_index+1; v_home:=(v_set->>'home')::integer; v_away:=(v_set->>'away')::integer;
      v_target:=case when p_stage<>'group' and v_index=3 then 15 else 25 end; v_win_by:=2;
      if greatest(v_home,v_away)<v_target or abs(v_home-v_away)<v_win_by then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
      if v_home>v_away then v_home_wins:=v_home_wins+1; else v_away_wins:=v_away_wins+1; end if;
    end loop;
    if p_stage='group' and (v_index<>1 or greatest(v_home_wins,v_away_wins)<>1) then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    if private.is_knockout_stage(p_stage) then
      if v_index not between 2 and 3 or greatest(v_home_wins,v_away_wins)<>2 then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
      if v_index=3 and (
        (case when (p_payload->'sets'->0->>'home')::integer>(p_payload->'sets'->0->>'away')::integer then 1 else 0 end)
        +(case when (p_payload->'sets'->1->>'home')::integer>(p_payload->'sets'->1->>'away')::integer then 1 else 0 end)
      ) in (0,2) then
        raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
      end if;
    end if;
  elsif p_rules_code in ('generic_knockout','generic_league') then
    if p_payload->>'kind'<>p_format_meta->>'result_kind' then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
    if p_payload->>'kind'='aggregate' and (p_payload->>'home')::integer=(p_payload->>'away')::integer
       and not (p_format_meta->>'draw_allowed')::boolean then raise exception 'FAWZ_TIE_REQUIRES_RESOLUTION' using errcode='22023'; end if;
    if p_payload->>'kind'='sets' and jsonb_array_length(p_payload->'sets')>(p_format_meta->>'best_of')::integer then
      raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
    end if;
  elsif p_rules_code='manual_ranked_event' then
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='22023';
  end if;
end;
$$;
revoke all on function private.assert_sport_result(text,text,jsonb,jsonb,jsonb) from public,anon,authenticated;

-- Add sport validation to the Plan 003 canonical result transaction.
create or replace function private.apply_match_result(
  p_match_id uuid,p_expected_version bigint,p_result_payload jsonb,p_reason text,p_is_correction boolean
)
returns public.tournament_matches
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_match public.tournament_matches; v_tournament public.tournaments; v_derived jsonb;
  v_winner uuid; v_old jsonb; v_revision integer; v_dependent_count bigint;
begin
  v_actor:=private.require_admin();
  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.version<>p_expected_version then raise exception 'FAWZ_STALE_VERSION' using errcode='40001'; end if;
  select * into v_tournament from public.tournaments where id=v_match.tournament_id for update;
  if v_match.participant_a_id is null or v_match.participant_b_id is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;
  if p_is_correction then
    if v_match.status<>'completed' or nullif(btrim(p_reason),'') is null then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
    if v_tournament.status::text='completed' and v_match.stage<>'final' then raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000'; end if;
  elsif v_match.status not in ('scheduled','live') then raise exception 'FAWZ_INVALID_TRANSITION' using errcode='22023'; end if;
  if private.dependent_match_started(v_match.id) then raise exception 'FAWZ_DEPENDENT_MATCH_STARTED' using errcode='55000'; end if;
  v_derived:=private.derive_match_result(v_match.stage,v_tournament.rules_code,p_result_payload);
  perform private.assert_sport_result(v_match.stage,v_tournament.rules_code,v_tournament.format_meta,p_result_payload,v_derived);
  v_winner:=case v_derived->>'winner_side' when 'home' then v_match.participant_a_id when 'away' then v_match.participant_b_id else null end;
  select count(*) into v_dependent_count from public.tournament_matches where source_a_match_id=v_match.id or source_b_match_id=v_match.id;
  if v_dependent_count>0 and v_winner is null then raise exception 'FAWZ_TIE_REQUIRES_RESOLUTION' using errcode='22023'; end if;
  v_old:=v_match.result_payload; v_revision:=v_match.result_revision+1;
  update public.tournament_matches set result_payload=p_result_payload,result_revision=v_revision,
    score_a=v_derived->>'home',score_b=v_derived->>'away',sets=coalesce(v_derived->'sets','[]'::jsonb),
    home_sets=nullif(v_derived->>'home_sets','')::smallint,away_sets=nullif(v_derived->>'away_sets','')::smallint,
    winner_id=v_winner,status='completed',is_live=false,completed_at=now(),status_reason=null,version=version+1
  where id=v_match.id returning * into v_match;
  insert into public.match_result_history(match_id,tournament_id,revision,old_result,new_result,reason,acted_by)
  values(v_match.id,v_match.tournament_id,v_revision,v_old,p_result_payload,case when p_is_correction then btrim(p_reason) else 'result_submitted' end,v_actor);
  update public.tournament_matches set participant_a_id=v_winner,version=version+1 where source_a_match_id=v_match.id and participant_a_id is distinct from v_winner;
  update public.tournament_matches set participant_b_id=v_winner,version=version+1 where source_b_match_id=v_match.id and participant_b_id is distinct from v_winner;
  if p_is_correction and v_tournament.status::text='completed' and v_match.stage='final' then
    delete from public.tournament_awards where tournament_id=v_match.tournament_id and award_type in ('champion','runner_up','first_place','second_place');
    insert into public.tournament_awards(tournament_id,award_type,team_id,label_en,label_ar) values
      (v_match.tournament_id,'champion',v_winner,'Champion','البطل'),
      (v_match.tournament_id,'runner_up',case when v_winner=v_match.participant_a_id then v_match.participant_b_id else v_match.participant_a_id end,'Runner-up','الوصيف');
  end if;
  return v_match;
end;
$$;
revoke all on function private.apply_match_result(uuid,bigint,jsonb,text,boolean) from public,anon,authenticated;

do $$
declare fn regprocedure;
begin
  foreach fn in array array[
    'public.admin_create_tournament(jsonb,text,jsonb)'::regprocedure,
    'public.admin_update_tournament_settings(uuid,bigint,jsonb)'::regprocedure,
    'public.admin_set_tournament_rules(uuid,bigint,text,jsonb)'::regprocedure,
    'public.admin_set_team_pots(uuid,bigint,jsonb)'::regprocedure,
    'public.admin_set_groups(uuid,bigint,jsonb)'::regprocedure,
    'public.admin_preview_fixtures(uuid,text,text,uuid,jsonb)'::regprocedure,
    'public.admin_publish_fixture_draw(uuid,bigint)'::regprocedure,
    'public.admin_reset_unstarted_fixtures(uuid,bigint,text,text)'::regprocedure,
    'public.admin_resolve_tiebreak(uuid,bigint,uuid,text,text,uuid[],text)'::regprocedure,
    'public.admin_set_rankings(uuid,bigint,jsonb,text)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to authenticated',fn);
  end loop;
end;
$$;
