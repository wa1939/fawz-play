-- Make the sport/rules relationship server-owned and fail closed at every write path.

alter table private.sport_registration_rules
  add column if not exists default_rules_code text;

update private.sport_registration_rules
set default_rules_code=case sport_key
  when 'football' then 'football_balanced_league_playoffs'
  when 'padel' then 'padel_groups_knockout'
  when 'volleyball' then 'volleyball_groups_knockout'
  when 'tennis' then 'generic_knockout'
  when 'cricket' then 'generic_knockout'
  when 'table_tennis' then 'generic_knockout'
  when 'esports_fifa' then 'generic_knockout'
  when 'esports_tekken' then 'generic_knockout'
end;

do $$
begin
  if (select count(*) from private.sport_registration_rules)<>8
     or exists(
       select 1
       from private.sport_registration_rules
       where default_rules_code is null
     ) then
    raise exception 'sport rule invariant: expected the exact eight configured sports';
  end if;

  if exists(
    select 1
    from public.tournaments tournament
    join private.sport_registration_rules rule on rule.sport_id=tournament.sport_id
    where tournament.rules_code is distinct from rule.default_rules_code
  ) then
    raise exception 'sport rule invariant: existing tournament rule mismatch';
  end if;
end;
$$;

alter table private.sport_registration_rules
  alter column default_rules_code set not null;

alter table private.sport_registration_rules
  drop constraint if exists sport_registration_rules_default_rule_check;
alter table private.sport_registration_rules
  add constraint sport_registration_rules_default_rule_check check (
    default_rules_code in (
      'football_balanced_league_playoffs','padel_groups_knockout',
      'volleyball_groups_knockout','generic_knockout','generic_league',
      'manual_ranked_event'
    )
    and ((sport_key='football')=(default_rules_code='football_balanced_league_playoffs'))
  );

create or replace function private.validate_tournament_matrix()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_rule private.sport_registration_rules;
  populated boolean;
begin
  select * into v_rule
  from private.sport_registration_rules
  where sport_id=new.sport_id;
  if not found then
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='23514';
  end if;
  if new.gender_division='female' and not v_rule.supports_female then
    raise exception 'FAWZ_DIVISION_NOT_SUPPORTED' using errcode='23514';
  end if;
  if new.rules_code is distinct from v_rule.default_rules_code then
    raise exception 'FAWZ_RULES_CODE_NOT_SUPPORTED' using errcode='23514';
  end if;
  if new.registration_policy<>v_rule.registration_policy
     or new.format<>v_rule.tournament_format
     or new.team_size<>v_rule.team_size
     or new.squad_min<>v_rule.squad_min
     or new.squad_max<>v_rule.squad_max
     or new.allow_free_agent<>(v_rule.registration_policy='team_or_free_agent') then
    raise exception 'FAWZ_VALIDATION_FAILED: tournament does not match sport registration matrix' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.sport_id,new.gender_division,new.season_year)
      is distinct from (old.sport_id,old.gender_division,old.season_year) then
    select exists(select 1 from public.tournament_participants where tournament_id=old.id)
      or exists(select 1 from public.tournament_teams where tournament_id=old.id)
      or exists(select 1 from public.team_invites where tournament_id=old.id)
      or exists(select 1 from public.fixture_draws where tournament_id=old.id)
      or exists(select 1 from public.tournament_matches where tournament_id=old.id)
    into populated;
    if populated then
      raise exception 'FAWZ_TOURNAMENT_CLASSIFICATION_LOCKED' using errcode='55000';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_tournament_matrix()
  from public,anon,authenticated,service_role;

drop trigger if exists validate_tournament_matrix on public.tournaments;
create trigger validate_tournament_matrix
before insert or update of
  sport_id,gender_division,registration_policy,season_year,format,
  team_size,squad_min,squad_max,allow_free_agent,rules_code
on public.tournaments
for each row execute function private.validate_tournament_matrix();

create or replace function public.admin_create_tournament(
  p_tournament jsonb,
  p_rules_code text,
  p_format_meta jsonb
)
returns public.tournaments language plpgsql security definer set search_path='' as $$
declare
  v_t public.tournaments;
  v_rule private.sport_registration_rules;
  v_sport_id uuid;
  v_division text;
  v_season integer;
begin
  perform private.assert_release_writes_available();
  perform private.require_admin();
  if jsonb_typeof(p_tournament)<>'object' then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  v_sport_id:=nullif(p_tournament->>'sport_id','')::uuid;
  v_division:=p_tournament->>'gender_division';
  v_season:=coalesce(nullif(p_tournament->>'season_year','')::integer,2026);
  if v_division not in ('male','female') or v_season not between 2026 and 2100
     or (nullif(btrim(p_tournament->>'name_ar'),'') is null
         and nullif(btrim(p_tournament->>'name_en'),'') is null) then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
  end if;
  select * into v_rule
  from private.sport_registration_rules
  where sport_id=v_sport_id;
  if not found then
    raise exception 'FAWZ_RULES_NOT_CONFIGURED' using errcode='23514';
  end if;
  if v_division='female' and not v_rule.supports_female then
    raise exception 'FAWZ_DIVISION_NOT_SUPPORTED' using errcode='23514';
  end if;
  if p_rules_code is distinct from v_rule.default_rules_code then
    raise exception 'FAWZ_RULES_CODE_NOT_SUPPORTED' using errcode='23514';
  end if;
  perform private.assert_rule_config(p_rules_code,p_format_meta);
  insert into public.tournaments(
    name_ar,name_en,description_ar,description_en,sport_id,format,max_teams,team_size,squad_min,squad_max,
    allow_free_agent,registration_deadline,starts_on,ends_on,default_venue,default_venue_address,
    default_venue_lat,default_venue_lng,cover_emoji,banner_url,rules_code,rules_version,format_meta,status,version,
    gender_division,registration_policy,season_year
  ) values(
    nullif(btrim(p_tournament->>'name_ar'),''),nullif(btrim(p_tournament->>'name_en'),''),
    nullif(btrim(p_tournament->>'description_ar'),''),nullif(btrim(p_tournament->>'description_en'),''),
    v_sport_id,v_rule.tournament_format,nullif(p_tournament->>'max_teams','')::integer,
    v_rule.team_size,v_rule.squad_min,v_rule.squad_max,
    v_rule.registration_policy='team_or_free_agent',nullif(p_tournament->>'registration_deadline','')::timestamptz,
    nullif(p_tournament->>'starts_on','')::date,nullif(p_tournament->>'ends_on','')::date,
    nullif(btrim(p_tournament->>'default_venue'),''),nullif(btrim(p_tournament->>'default_venue_address'),''),
    nullif(p_tournament->>'default_venue_lat','')::numeric,nullif(p_tournament->>'default_venue_lng','')::numeric,
    nullif(btrim(p_tournament->>'cover_emoji'),''),nullif(btrim(p_tournament->>'banner_url'),''),
    p_rules_code,1,p_format_meta,'upcoming',1,v_division,v_rule.registration_policy,v_season
  ) returning * into v_t;
  return v_t;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023';
end;
$$;
revoke all on function public.admin_create_tournament(jsonb,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.admin_create_tournament(jsonb,text,jsonb)
  to authenticated;

create or replace function public.get_admin_sport_tournament_capabilities()
returns table(
  sport_id uuid,
  sport_key text,
  name_ar text,
  name_en text,
  registration_policy text,
  supports_female boolean,
  rules_code text
)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_admin();
  return query
  select s.id,s.key,s.name_ar,s.name_en,r.registration_policy,r.supports_female,
         r.default_rules_code
  from private.sport_registration_rules r
  join public.sports s on s.id=r.sport_id
  order by s.sort_order,s.key;
end;
$$;
revoke all on function public.get_admin_sport_tournament_capabilities()
  from public,anon,authenticated,service_role;
grant execute on function public.get_admin_sport_tournament_capabilities()
  to authenticated;

comment on function public.get_admin_sport_tournament_capabilities()
  is 'Returns the admin-visible registration matrix and server-owned default rule for each sport.';
