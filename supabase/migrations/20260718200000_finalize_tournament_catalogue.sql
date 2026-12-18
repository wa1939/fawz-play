-- Final, fail-closed 2026 tournament catalogue boundary.

insert into public.sports(key,name_ar,name_en,icon,sort_order)
values ('esports_tekken','إي سبورتس - تيكن','eSports — Tekken','🎮',90)
on conflict(key) do update set
  name_ar=excluded.name_ar,
  name_en=excluded.name_en,
  icon=excluded.icon,
  sort_order=excluded.sort_order;

alter table private.sport_registration_rules
  add column if not exists supports_female boolean not null default false;

insert into private.sport_registration_rules(
  sport_id,sport_key,registration_policy,tournament_format,
  team_size,squad_min,squad_max,requires_sport_profile,requires_position,supports_female
)
select s.id,v.sport_key,v.policy,v.format::public.tournament_format,
       v.team_size,v.squad_min,v.squad_max,v.requires_profile,v.requires_position,v.supports_female
from (values
  ('football','team_or_free_agent','team',11,16,16,true,true,false),
  ('padel','team_only','team',2,2,2,false,false,true),
  ('volleyball','team_only','team',6,6,6,false,false,false),
  ('tennis','team_only','team',2,2,2,false,false,true),
  ('cricket','team_only','team',11,11,11,false,false,false),
  ('table_tennis','individual','solo',1,1,1,false,false,true),
  ('esports_fifa','individual','solo',1,1,1,false,false,true),
  ('esports_tekken','individual','solo',1,1,1,false,false,true)
) v(sport_key,policy,format,team_size,squad_min,squad_max,requires_profile,requires_position,supports_female)
join public.sports s on s.key=v.sport_key
on conflict(sport_id) do update set
  sport_key=excluded.sport_key,
  registration_policy=excluded.registration_policy,
  tournament_format=excluded.tournament_format,
  team_size=excluded.team_size,
  squad_min=excluded.squad_min,
  squad_max=excluded.squad_max,
  requires_sport_profile=excluded.requires_sport_profile,
  requires_position=excluded.requires_position,
  supports_female=excluded.supports_female;

do $$
begin
  if (select count(*) from private.sport_registration_rules)<>8
     or exists(
       select 1
       from private.sport_registration_rules
       where sport_key='bowling'
     ) then
    raise exception 'final catalogue: expected exactly eight active sport rules';
  end if;
end;
$$;

alter table private.sport_registration_rules
  drop constraint if exists sport_registration_rules_free_agents_only_football;
alter table private.sport_registration_rules
  add constraint sport_registration_rules_free_agents_only_football
  check (registration_policy<>'team_or_free_agent' or sport_key='football');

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

create table private.final_catalogue_retirement_audit(
  operation_key text primary key,
  participant_snapshot jsonb not null,
  approved_hash text not null,
  recorded_at timestamptz not null default now()
);
revoke all on table private.final_catalogue_retirement_audit
  from public,anon,authenticated,service_role;

create or replace function private.apply_final_tournament_catalogue(p_expected_hash text)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_source_count bigint;
  v_auth_user_count bigint;
  v_profile_count bigint;
  v_invited_athlete_count bigint;
  v_admin_role_count bigint;
  v_retired_ids uuid[];
  v_contract_change_ids uuid[];
  v_table record;
  v_table_dependency_count bigint;
  v_retired_dependency_count bigint := 0;
  v_contract_dependency_count bigint;
  v_non_football_free_agent_count bigint;
  v_participant public.tournament_participants%rowtype;
  v_participant_hash text;
begin
  select count(*) into v_auth_user_count from auth.users;
  select count(*) into v_profile_count from public.profiles;
  select count(*) into v_invited_athlete_count from public.invited_guests;
  select count(*) into v_admin_role_count from public.user_roles where role='admin';

  select count(*) into v_source_count
  from public.tournaments
  where season_year=2026;

  if v_source_count=0 then
    return;
  end if;

  if v_source_count=13
     and not exists(
       select 1
       from public.tournaments t
       join public.sports s on s.id=t.sport_id
       where t.season_year=2026 and (s.key,t.gender_division) not in (
         ('football','male'),('padel','male'),('padel','female'),
         ('volleyball','male'),('tennis','male'),('tennis','female'),
         ('cricket','male'),('table_tennis','male'),('table_tennis','female'),
         ('esports_fifa','male'),('esports_fifa','female'),
         ('esports_tekken','male'),('esports_tekken','female')
       )
     ) then
    perform t.id
    from public.tournaments t
    where t.season_year=2026
    order by t.id
    for update;

    if exists(
      select 1
      from public.tournaments t
      join public.sports s on s.id=t.sport_id
      where s.key='bowling'
    ) then
      raise exception 'final catalogue: Bowling tournament exists';
    end if;
    if exists(
      select 1
      from public.tournaments
      where prizes_ar is not null or prizes_en is not null
        or prize_pool_ar is not null or prize_pool_en is not null
        or prize_1st_ar is not null or prize_1st_en is not null
        or prize_2nd_ar is not null or prize_2nd_en is not null
        or prize_3rd_ar is not null or prize_3rd_en is not null
    ) then
      raise exception 'final catalogue: prize values must remain null';
    end if;

    if exists(
      select 1
      from public.tournaments t
      join public.sports s on s.id=t.sport_id
      left join (values
        ('football','team_or_free_agent','team',11,16,16),
        ('padel','team_only','team',2,2,2),
        ('volleyball','team_only','team',6,6,6),
        ('tennis','team_only','team',2,2,2),
        ('cricket','team_only','team',11,11,11),
        ('table_tennis','individual','solo',1,1,1),
        ('esports_fifa','individual','solo',1,1,1),
        ('esports_tekken','individual','solo',1,1,1)
      ) v(sport_key,policy,format,team_size,squad_min,squad_max)
        on v.sport_key=s.key
      where t.season_year=2026
        and (v.sport_key is null
          or t.registration_policy is distinct from v.policy
          or t.format::text is distinct from v.format
          or t.team_size is distinct from v.team_size
          or t.squad_min is distinct from v.squad_min
          or t.squad_max is distinct from v.squad_max
          or t.allow_free_agent is distinct from (v.policy='team_or_free_agent'))
    ) or (select count(*) from private.sport_registration_rules)<>8
      or exists(
        select 1
        from private.sport_registration_rules r
        full join (values
          ('football','team_or_free_agent','team',11,16,16,false),
          ('padel','team_only','team',2,2,2,true),
          ('volleyball','team_only','team',6,6,6,false),
          ('tennis','team_only','team',2,2,2,true),
          ('cricket','team_only','team',11,11,11,false),
          ('table_tennis','individual','solo',1,1,1,true),
          ('esports_fifa','individual','solo',1,1,1,true),
          ('esports_tekken','individual','solo',1,1,1,true)
        ) v(sport_key,policy,format,team_size,squad_min,squad_max,supports_female)
          using(sport_key)
        where r.sport_key is null or v.sport_key is null
          or r.registration_policy is distinct from v.policy
          or r.tournament_format::text is distinct from v.format
          or r.team_size is distinct from v.team_size
          or r.squad_min is distinct from v.squad_min
          or r.squad_max is distinct from v.squad_max
          or r.supports_female is distinct from v.supports_female
      )
      or (select count(*) from public.tournaments
          where season_year=2026 and status='upcoming' and registration_open)<>13
      or (select count(*) from public.tournaments t
          join public.sports s on s.id=t.sport_id
          where t.season_year=2026 and s.key='esports_tekken')<>2
      or exists(
        select 1
        from public.tournaments t
        join public.sports s on s.id=t.sport_id
        join private.sport_registration_rules r on r.sport_id=t.sport_id
        where t.season_year=2026 and t.gender_division='female' and not r.supports_female
      )
      or exists(
        select 1
        from public.tournament_participants p
        join public.tournaments t on t.id=p.tournament_id
        join public.sports s on s.id=t.sport_id
        where p.is_free_agent and p.team_id is null and s.key<>'football'
      )
      or (select count(*) from private.final_catalogue_retirement_audit)<>1
      or (select count(*) from private.final_catalogue_retirement_audit
          where operation_key='final-2026-catalogue' and approved_hash=p_expected_hash)<>1 then
      raise exception 'final catalogue: 13-row final state drift';
    end if;
    return;
  end if;

  if v_source_count<>14 then
    raise exception 'final catalogue: expected audited 14-row source';
  end if;

  perform t.id
  from public.tournaments t
  where t.season_year=2026
  order by t.id
  for update;

  if exists(
    select 1
    from public.tournaments t
    join public.sports s on s.id=t.sport_id
    where s.key='bowling'
  ) then
    raise exception 'final catalogue: Bowling tournament exists';
  end if;
  if exists(
    select 1
    from public.tournaments
    where prizes_ar is not null or prizes_en is not null
      or prize_pool_ar is not null or prize_pool_en is not null
      or prize_1st_ar is not null or prize_1st_en is not null
      or prize_2nd_ar is not null or prize_2nd_en is not null
      or prize_3rd_ar is not null or prize_3rd_en is not null
  ) then
    raise exception 'final catalogue: prize values must remain null';
  end if;

  if (select count(*)
      from public.tournaments t
      join public.sports s on s.id=t.sport_id
      where t.season_year=2026 and (s.key,t.gender_division) in (
        ('football','male'),('football','female'),
        ('padel','male'),('padel','female'),
        ('volleyball','male'),('volleyball','female'),
        ('tennis','male'),('tennis','female'),
        ('cricket','male'),('cricket','female'),
        ('table_tennis','male'),('table_tennis','female'),
        ('esports_fifa','male'),('esports_fifa','female')
      ))<>14
     or exists(
       select 1
       from public.tournaments t
       join public.sports s on s.id=t.sport_id
       where t.season_year=2026
       group by s.key
       having count(*)<>2 or count(distinct t.gender_division)<>2
     )
     or (select count(*) from public.tournaments
         where season_year=2026 and status='upcoming' and registration_open)<>14 then
    raise exception 'final catalogue: audited source shape changed';
  end if;

  select array_agg(t.id order by t.id) into v_retired_ids
  from public.tournaments t
  join public.sports s on s.id=t.sport_id
  where t.season_year=2026
    and t.gender_division='female'
    and s.key in ('football','volleyball','cricket');
  if cardinality(v_retired_ids) is distinct from 3 then
    raise exception 'final catalogue: retired women divisions are missing';
  end if;

  for v_table in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema=c.table_schema and t.table_name=c.table_name
    where c.table_schema='public'
      and c.column_name='tournament_id'
      and c.table_name<>'tournaments'
      and t.table_type='BASE TABLE'
    order by c.table_name
  loop
    execute format(
      'select 1 from public.%I where tournament_id=any($1) for update',
      v_table.table_name
    ) using v_retired_ids;
    execute format(
      'select count(*) from public.%I where tournament_id=any($1)',
      v_table.table_name
    ) into v_table_dependency_count using v_retired_ids;
    v_retired_dependency_count:=v_retired_dependency_count+v_table_dependency_count;
  end loop;
  if v_retired_dependency_count<>0 then
    raise exception 'final catalogue: retired women divisions are no longer empty (%)',
      v_retired_dependency_count;
  end if;

  select count(*) into v_non_football_free_agent_count
  from public.tournament_participants p
  join public.tournaments t on t.id=p.tournament_id
  join public.sports s on s.id=t.sport_id
  where p.is_free_agent and p.team_id is null and s.key<>'football';
  if v_non_football_free_agent_count<>1 then
    raise exception 'final catalogue: expected one non-Football free player';
  end if;

  select p.* into v_participant
  from public.tournament_participants p
  join public.tournaments t on t.id=p.tournament_id
  join public.sports s on s.id=t.sport_id
  where p.is_free_agent and p.team_id is null and s.key<>'football'
    and s.key='cricket' and t.season_year=2026 and t.gender_division='male';
  if not found then
    raise exception 'final catalogue: non-Football free player is not men''s Cricket';
  end if;

  v_participant_hash:=encode(extensions.digest(convert_to(jsonb_build_object(
    'id',v_participant.id,
    'user_id',v_participant.user_id,
    'tournament_id',v_participant.tournament_id,
    'is_free_agent',v_participant.is_free_agent,
    'team_id',v_participant.team_id,
    'team_role',v_participant.team_role,
    'registered_at',v_participant.registered_at
  )::text,'UTF8'),'sha256'),'hex');
  if v_participant_hash is distinct from p_expected_hash then
    raise exception 'final catalogue: approved Cricket registration hash mismatch';
  end if;

  insert into private.final_catalogue_retirement_audit(
    operation_key,participant_snapshot,approved_hash
  ) values(
    'final-2026-catalogue',to_jsonb(v_participant),v_participant_hash
  );
  delete from public.tournament_participants where id=v_participant.id;

  select coalesce(array_agg(t.id order by t.id),'{}'::uuid[])
  into v_contract_change_ids
  from public.tournaments t
  join public.sports s on s.id=t.sport_id
  join private.sport_registration_rules r on r.sport_id=t.sport_id
  where t.season_year=2026
    and not (t.gender_division='female' and s.key in ('football','volleyball','cricket'))
    and (t.registration_policy is distinct from r.registration_policy
      or t.format is distinct from r.tournament_format
      or t.team_size is distinct from r.team_size
      or t.squad_min is distinct from r.squad_min
      or t.squad_max is distinct from r.squad_max
      or t.allow_free_agent is distinct from (r.registration_policy='team_or_free_agent'));

  select
    (select count(*) from public.tournament_participants where tournament_id=any(v_contract_change_ids))
    +(select count(*) from public.tournament_teams where tournament_id=any(v_contract_change_ids))
    +(select count(*) from public.team_invites where tournament_id=any(v_contract_change_ids))
    +(select count(*) from public.fixture_draws where tournament_id=any(v_contract_change_ids))
    +(select count(*) from public.tournament_matches where tournament_id=any(v_contract_change_ids))
  into v_contract_dependency_count;
  if v_contract_dependency_count<>0 then
    raise exception 'final catalogue: contract-changing tournaments have dependencies (%)',
      v_contract_dependency_count;
  end if;

  delete from public.tournaments where id=any(v_retired_ids);

  update public.tournaments t
  set registration_policy=v.policy,
      format=v.format::public.tournament_format,
      team_size=v.team_size,
      squad_min=v.squad_min,
      squad_max=v.squad_max,
      allow_free_agent=(v.policy='team_or_free_agent'),
      version=t.version+case when
        t.registration_policy is distinct from v.policy
        or t.format::text is distinct from v.format
        or t.team_size is distinct from v.team_size
        or t.squad_min is distinct from v.squad_min
        or t.squad_max is distinct from v.squad_max
        or t.allow_free_agent is distinct from (v.policy='team_or_free_agent')
        then 1 else 0 end
  from public.sports s
  join (values
    ('football','team_or_free_agent','team',11,16,16),
    ('padel','team_only','team',2,2,2),
    ('volleyball','team_only','team',6,6,6),
    ('tennis','team_only','team',2,2,2),
    ('cricket','team_only','team',11,11,11),
    ('table_tennis','individual','solo',1,1,1),
    ('esports_fifa','individual','solo',1,1,1)
  ) v(sport_key,policy,format,team_size,squad_min,squad_max)
    on v.sport_key=s.key
  where t.sport_id=s.id and t.season_year=2026;

  insert into public.tournaments(
    schedule_item_id,max_teams,sport_id,name_ar,name_en,description_ar,description_en,
    rules_ar,rules_en,prizes_ar,prizes_en,starts_on,ends_on,banner_url,
    default_venue,default_venue_address,default_venue_lat,default_venue_lng,
    format_meta,season_year,rules_code,rules_version,cover_emoji,
    prize_pool_ar,prize_pool_en,prize_1st_ar,prize_1st_en,
    prize_2nd_ar,prize_2nd_en,prize_3rd_ar,prize_3rd_en,
    gender_division,status,registration_open,roster_locked,
    registration_deadline,fixtures_published_at,registration_policy,
    allow_free_agent,format,team_size,squad_min,squad_max
  )
  select
    fifa.schedule_item_id,fifa.max_teams,tekken.id,
    case fifa.gender_division when 'male' then 'بطولة تيكن للرجال' else 'بطولة تيكن للسيدات' end,
    case fifa.gender_division when 'male' then 'Tekken Men Tournament' else 'Tekken Women Tournament' end,
    fifa.description_ar,fifa.description_en,fifa.rules_ar,fifa.rules_en,
    null,null,fifa.starts_on,fifa.ends_on,fifa.banner_url,
    fifa.default_venue,fifa.default_venue_address,fifa.default_venue_lat,fifa.default_venue_lng,
    fifa.format_meta,2026,fifa.rules_code,fifa.rules_version,fifa.cover_emoji,
    null,null,null,null,null,null,null,null,
    fifa.gender_division,'upcoming',true,false,
    null,null,'individual',false,'solo',1,1,1
  from public.tournaments fifa
  join public.sports fifa_sport on fifa_sport.id=fifa.sport_id and fifa_sport.key='esports_fifa'
  cross join lateral (
    select id from public.sports where key='esports_tekken'
  ) tekken
  where fifa.season_year=2026
  order by fifa.gender_division;

  if exists(
    select 1
    from public.tournaments t
    join public.sports s on s.id=t.sport_id
    where t.season_year=2026 and s.key='esports_tekken'
      and (t.prizes_ar is not null or t.prizes_en is not null
        or t.prize_pool_ar is not null or t.prize_pool_en is not null
        or t.prize_1st_ar is not null or t.prize_1st_en is not null
        or t.prize_2nd_ar is not null or t.prize_2nd_en is not null
        or t.prize_3rd_ar is not null or t.prize_3rd_en is not null)
  ) then
    raise exception 'final catalogue: prize values must remain null';
  end if;
  if exists(
    select 1
    from public.tournaments t
    join public.sports s on s.id=t.sport_id
    where s.key='bowling'
  ) then
    raise exception 'final catalogue: Bowling tournament exists';
  end if;
  if exists(
    select 1
    from public.tournaments
    where prizes_ar is not null or prizes_en is not null
      or prize_pool_ar is not null or prize_pool_en is not null
      or prize_1st_ar is not null or prize_1st_en is not null
      or prize_2nd_ar is not null or prize_2nd_en is not null
      or prize_3rd_ar is not null or prize_3rd_en is not null
  ) then
    raise exception 'final catalogue: prize values must remain null';
  end if;

  if (select count(*) from public.tournaments where season_year=2026)<>13
     or (select count(*) from public.tournaments where season_year=2026 and gender_division='male')<>8
     or (select count(*) from public.tournaments where season_year=2026 and gender_division='female')<>5
     or (select count(*) from public.tournaments
         where season_year=2026 and status='upcoming' and registration_open)<>13
     or exists(
       select 1
       from public.tournaments t
       join public.sports s on s.id=t.sport_id
       left join (values
         ('football','team_or_free_agent','team',11,16,16),
         ('padel','team_only','team',2,2,2),
         ('volleyball','team_only','team',6,6,6),
         ('tennis','team_only','team',2,2,2),
         ('cricket','team_only','team',11,11,11),
         ('table_tennis','individual','solo',1,1,1),
         ('esports_fifa','individual','solo',1,1,1),
         ('esports_tekken','individual','solo',1,1,1)
       ) v(sport_key,policy,format,team_size,squad_min,squad_max)
         on v.sport_key=s.key
       where t.season_year=2026
         and (v.sport_key is null
           or t.registration_policy is distinct from v.policy
           or t.format::text is distinct from v.format
           or t.team_size is distinct from v.team_size
           or t.squad_min is distinct from v.squad_min
           or t.squad_max is distinct from v.squad_max
           or t.allow_free_agent is distinct from (v.policy='team_or_free_agent'))
     )
     or exists(
       select 1
       from public.tournaments t
       join public.sports s on s.id=t.sport_id
       left join (values
         ('football','male'),('padel','male'),('padel','female'),
         ('volleyball','male'),('tennis','male'),('tennis','female'),
         ('cricket','male'),('table_tennis','male'),('table_tennis','female'),
         ('esports_fifa','male'),('esports_fifa','female'),
         ('esports_tekken','male'),('esports_tekken','female')
       ) expected(sport_key,division)
         on expected.sport_key=s.key and expected.division=t.gender_division
       where t.season_year=2026 and expected.sport_key is null
     )
     or exists(
       select 1
       from public.tournaments t
       join private.sport_registration_rules r on r.sport_id=t.sport_id
       where t.season_year=2026 and t.gender_division='female' and not r.supports_female
     )
     or exists(
       select 1
       from public.tournament_participants p
       join public.tournaments t on t.id=p.tournament_id
       join public.sports s on s.id=t.sport_id
       where p.is_free_agent and p.team_id is null and s.key<>'football'
     )
     or (select count(*) from private.final_catalogue_retirement_audit)<>1
     or (select count(*) from private.final_catalogue_retirement_audit
         where operation_key='final-2026-catalogue' and approved_hash=p_expected_hash)<>1 then
    raise exception 'final catalogue: exact 13-row postcondition failed';
  end if;

  if (select count(*) from auth.users)<>v_auth_user_count
     or (select count(*) from public.profiles)<>v_profile_count
     or (select count(*) from public.invited_guests)<>v_invited_athlete_count
     or (select count(*) from public.user_roles where role='admin')<>v_admin_role_count then
    raise exception 'final catalogue: account aggregate changed';
  end if;
end;
$$;

create or replace function private.apply_final_tournament_catalogue()
returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.apply_final_tournament_catalogue(
    'f3e00e2c935a4272505b2702433f8aa17c73e2b89183f1550f9c763ee23b5855'
  );
end;
$$;

create or replace function public.get_admin_sport_registration_capabilities()
returns table(
  sport_id uuid,
  sport_key text,
  name_ar text,
  name_en text,
  registration_policy text,
  supports_female boolean
)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_admin();
  return query
  select s.id,s.key,s.name_ar,s.name_en,r.registration_policy,r.supports_female
  from private.sport_registration_rules r
  join public.sports s on s.id=r.sport_id
  order by s.sort_order,s.key;
end;
$$;
revoke all on function public.get_admin_sport_registration_capabilities()
  from public,anon,authenticated,service_role;
grant execute on function public.get_admin_sport_registration_capabilities()
  to authenticated;

update public.player_sport_profiles profile
set looking_for_team=false
where profile.looking_for_team
  and profile.sport_id<>(select id from public.sports where key='football');

revoke all on function private.apply_final_tournament_catalogue(text)
  from public,anon,authenticated,service_role;
revoke all on function private.apply_final_tournament_catalogue()
  from public,anon,authenticated,service_role;

select private.apply_final_tournament_catalogue();
