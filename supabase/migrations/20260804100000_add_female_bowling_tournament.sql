-- Add the women-only Bowling competition without reopening any retired divisions.

alter table private.sport_registration_rules
  add column if not exists supports_male boolean not null default true;

update private.sport_registration_rules
set supports_male=true
where sport_key<>'bowling' and supports_male is distinct from true;

insert into private.sport_registration_rules(
  sport_id,sport_key,registration_policy,tournament_format,
  team_size,squad_min,squad_max,requires_sport_profile,requires_position,
  supports_female,supports_male,default_rules_code
)
select s.id,'bowling','team_only','team'::public.tournament_format,
       4,4,6,false,false,true,false,'manual_ranked_event'
from public.sports s
where s.key='bowling'
on conflict(sport_id) do update set
  sport_key=excluded.sport_key,
  registration_policy=excluded.registration_policy,
  tournament_format=excluded.tournament_format,
  team_size=excluded.team_size,
  squad_min=excluded.squad_min,
  squad_max=excluded.squad_max,
  requires_sport_profile=excluded.requires_sport_profile,
  requires_position=excluded.requires_position,
  supports_female=excluded.supports_female,
  supports_male=excluded.supports_male,
  default_rules_code=excluded.default_rules_code;

alter table private.sport_registration_rules
  drop constraint if exists sport_registration_rules_division_support_check;
alter table private.sport_registration_rules
  add constraint sport_registration_rules_division_support_check
  check (supports_female or supports_male);

create or replace function private.validate_tournament_matrix()
returns trigger language plpgsql security definer set search_path='' as $function$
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
  if new.gender_division='male' and not v_rule.supports_male then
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
$function$;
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
returns public.tournaments language plpgsql security definer set search_path='' as $function$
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
  if v_division='male' and not v_rule.supports_male then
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
$function$;
revoke all on function public.admin_create_tournament(jsonb,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.admin_create_tournament(jsonb,text,jsonb)
  to authenticated;

-- One open 2026 women-only Bowling tournament. All prize fields intentionally stay null.
insert into public.tournaments(
  id,sport_id,name_ar,name_en,description_ar,description_en,
  format,max_teams,team_size,squad_min,squad_max,
  allow_free_agent,registration_deadline,starts_on,ends_on,
  cover_emoji,format_meta,season_year,rules_code,rules_version,
  gender_division,status,registration_open,roster_locked,registration_policy
)
select
  '20000000-0000-4000-8000-000000000014'::uuid,
  s.id,'بطولة البولينج للسيدات','Women''s Bowling Tournament',
  'بطولة البولينج للسيدات','Women''s bowling',
  'team'::public.tournament_format,12,4,4,6,
  false,'2026-08-15 23:59:00+03'::timestamptz,'2026-08-20'::date,'2026-08-21'::date,
  '🎳','{"score_label":"Points"}'::jsonb,2026,'manual_ranked_event',1,
  'female','upcoming',true,false,'team_only'
from public.sports s
where s.key='bowling'
  and not exists(
    select 1 from public.tournaments t
    where t.id='20000000-0000-4000-8000-000000000014'::uuid
  );

do $postcondition$
declare
  v_bowling_rule_count integer;
  v_female_bowling_count integer;
  v_male_bowling_count integer;
begin
  select count(*) into v_bowling_rule_count
  from private.sport_registration_rules where sport_key='bowling'
    and registration_policy='team_only'
    and tournament_format='team'::public.tournament_format
    and team_size=4 and squad_min=4 and squad_max=6
    and supports_female and not supports_male
    and default_rules_code='manual_ranked_event';
  if v_bowling_rule_count<>1 then
    raise exception 'female Bowling rule postcondition failed';
  end if;
  select count(*) into v_female_bowling_count
  from public.tournaments t join public.sports s on s.id=t.sport_id
  where s.key='bowling' and t.season_year=2026 and t.gender_division='female';
  select count(*) into v_male_bowling_count
  from public.tournaments t join public.sports s on s.id=t.sport_id
  where s.key='bowling' and t.season_year=2026 and t.gender_division='male';
  if v_female_bowling_count<>1 or v_male_bowling_count<>0 then
    raise exception 'female Bowling tournament postcondition failed';
  end if;
  if exists(
    select 1 from public.tournaments t
    join public.sports s on s.id=t.sport_id
    where s.key='bowling' and t.season_year=2026 and t.gender_division='female'
      and (t.allow_free_agent or t.prizes_ar is not null or t.prizes_en is not null
        or t.prize_pool_ar is not null or t.prize_pool_en is not null
        or t.prize_1st_ar is not null or t.prize_1st_en is not null
        or t.prize_2nd_ar is not null or t.prize_2nd_en is not null
        or t.prize_3rd_ar is not null or t.prize_3rd_en is not null)
  ) then
    raise exception 'female Bowling tournament settings postcondition failed';
  end if;
end;
$postcondition$;
