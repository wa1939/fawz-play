create or replace function private.generate_group_playoff_manifest(p_tournament_id uuid, p_seed text)
returns jsonb
language plpgsql
stable
set search_path=''
as $$
declare
  v_snapshot jsonb:=private.current_team_snapshot(p_tournament_id);
  v_meta jsonb; v_advance integer; v_teams uuid[]; v_n integer; v_size integer; v_byes integer; v_r1 integer; v_best integer;
  v_rounds jsonb:='[]'::jsonb; v_matches jsonb:='[]'::jsonb;
  v_pair_keys text[]:=array[]::text[]; v_slots jsonb[]:=array[]::jsonb[]; v_next jsonb[];
  v_i integer; v_round integer; v_key text; v_stage text; v_a jsonb; v_b jsonb;
  v_bye_used integer:=0; v_win_used integer:=0; v_slot_total integer; v_revision text;
begin
  select coalesce(t.format_meta,'{}'::jsonb) into v_meta from public.tournaments t where t.id=p_tournament_id;
  v_advance:=coalesce(nullif(v_meta->>'advance_per_group','')::integer,2);
  v_best:=coalesce(nullif(v_meta->>'best_of','')::integer,1);
  if v_best<1 or mod(v_best,2)=0 then v_best:=1; end if;

  -- every group match must be finished before the knockout draw can be seeded
  if exists(
    select 1 from public.tournament_matches m
    where m.tournament_id=p_tournament_id and m.stage='group' and m.status<>'completed'
  ) or not exists(
    select 1 from public.tournament_matches m where m.tournament_id=p_tournament_id and m.stage='group'
  ) then
    raise exception 'ESG_RULES_NOT_CONFIGURED' using errcode='22023';
  end if;

  select array_agg(q.team_id order by q.rank, encode(extensions.digest(p_seed||':'||q.team_id::text,'sha256'),'hex')),
         max(q.standings_revision)
    into v_teams, v_revision
  from public.get_tournament_standings(p_tournament_id,null) q
  where q.rank<=v_advance;

  v_n:=coalesce(array_length(v_teams,1),0);
  if v_n<2 then raise exception 'ESG_RULES_NOT_CONFIGURED' using errcode='22023'; end if;

  v_size:=power(2,ceil(log(2,v_n::numeric)))::integer;
  v_byes:=v_size-v_n;
  v_r1:=v_n-(v_size/2);
  v_stage:=case v_size when 2 then 'final' when 4 then 'semifinal' when 8 then 'quarterfinal'
    when 16 then 'round_of_16' when 32 then 'round_of_32' else 'play_in' end;

  for v_i in 1..v_r1 loop
    v_key:=format('gko-r1-m%s',v_i);
    v_matches:=v_matches||jsonb_build_array(jsonb_build_object(
      'fixture_key',v_key,'order',v_i,
      'home_team_id',v_teams[v_byes+(2*v_i)-1],'away_team_id',v_teams[v_byes+(2*v_i)],'best_of',v_best
    ));
    v_pair_keys:=array_append(v_pair_keys,v_key);
  end loop;
  v_rounds:=v_rounds||jsonb_build_array(jsonb_build_object('round',1,'matches',v_matches));

  v_slot_total:=v_size/2;
  for v_i in 1..v_slot_total loop
    if v_bye_used<v_byes and (mod(v_i,2)=1 or v_win_used>=v_r1) then
      v_bye_used:=v_bye_used+1;
      v_slots:=v_slots||jsonb_build_object('team_id',v_teams[v_bye_used]);
    else
      v_win_used:=v_win_used+1;
      v_slots:=v_slots||jsonb_build_object('source_key',v_pair_keys[v_win_used]);
    end if;
  end loop;

  v_round:=1;
  while coalesce(array_length(v_slots,1),0)>1 loop
    v_round:=v_round+1; v_matches:='[]'::jsonb; v_next:=array[]::jsonb[];
    for v_i in 1..(array_length(v_slots,1)/2) loop
      v_a:=v_slots[(2*v_i)-1]; v_b:=v_slots[2*v_i];
      v_key:=format('gko-r%s-m%s',v_round,v_i);
      v_matches:=v_matches||jsonb_build_array(
        jsonb_build_object('fixture_key',v_key,'order',v_i,'best_of',v_best)
        || case when v_a ? 'team_id' then jsonb_build_object('home_team_id',v_a->>'team_id')
                else jsonb_build_object('source_a_key',v_a->>'source_key') end
        || case when v_b ? 'team_id' then jsonb_build_object('away_team_id',v_b->>'team_id')
                else jsonb_build_object('source_b_key',v_b->>'source_key') end
      );
      v_next:=v_next||jsonb_build_object('source_key',v_key);
    end loop;
    v_rounds:=v_rounds||jsonb_build_array(jsonb_build_object('round',v_round,'matches',v_matches));
    v_slots:=v_next;
  end loop;

  return jsonb_build_object(
    'schema_version',1,'stage',v_stage,'algorithm','group_playoff_knockout_v1',
    'source_standings_revision',v_revision,'team_snapshot',v_snapshot,'rounds',v_rounds
  );
end;
$$;
revoke all on function private.generate_group_playoff_manifest(uuid,text) from public,anon,authenticated;

create or replace function public.admin_preview_fixtures(
  p_tournament_id uuid,p_stage text,p_random_seed text,p_idempotency_key uuid,p_manual_manifest jsonb default null
)
returns public.fixture_draws
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid; v_t public.tournaments; v_draw public.fixture_draws;
  v_manifest jsonb; v_fairness jsonb:='{}'::jsonb; v_revision integer; v_source_revision text; v_stage text;
begin
  v_actor:=private.require_admin();
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'ESG_NOT_FOUND' using errcode='P0002'; end if;
  perform private.assert_rule_config(v_t.rules_code,v_t.format_meta);
  select * into v_draw from public.fixture_draws where tournament_id=p_tournament_id and idempotency_key=p_idempotency_key;
  if found then return v_draw; end if;
  if nullif(btrim(p_random_seed),'') is null then raise exception 'ESG_VALIDATION_FAILED' using errcode='22023'; end if;

  v_stage:=p_stage;
  if p_manual_manifest is not null then
    v_manifest:=p_manual_manifest;
  elsif v_t.rules_code='football_balanced_league_playoffs' and p_stage='league' then
    select f.manifest,f.fairness into v_manifest,v_fairness from private.generate_football_manifest(p_tournament_id,p_random_seed) f;
  elsif v_t.rules_code in ('padel_groups_knockout','volleyball_groups_knockout') and p_stage='group' then
    v_manifest:=private.generate_group_manifest(p_tournament_id,v_t.rules_code);
  elsif v_t.rules_code in ('padel_groups_knockout','volleyball_groups_knockout')
        and p_stage in ('play_in','round_of_32','round_of_16','quarterfinal','semifinal','final') then
    v_manifest:=private.generate_group_playoff_manifest(p_tournament_id,p_random_seed);
    v_stage:=v_manifest->>'stage';
  elsif v_t.rules_code='generic_knockout' then
    v_manifest:=private.generate_knockout_manifest(p_tournament_id,p_random_seed);
    v_stage:=v_manifest->>'stage';
  else
    raise exception 'ESG_RULES_NOT_CONFIGURED' using errcode='22023';
  end if;
  perform private.validate_fixture_manifest(p_tournament_id,v_stage,v_manifest);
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
revoke all on function public.admin_preview_fixtures(uuid,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_preview_fixtures(uuid,text,text,uuid,jsonb) to authenticated;
