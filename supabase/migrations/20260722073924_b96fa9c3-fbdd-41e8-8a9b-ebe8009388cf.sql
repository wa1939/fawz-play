
-- Baloot sport: men-only, teams of 2.

insert into public.sports(key,name_ar,name_en,icon,sort_order)
values ('baloot','بلوت','Baloot','🃏',100)
on conflict(key) do update set
  name_ar=excluded.name_ar,
  name_en=excluded.name_en,
  icon=excluded.icon,
  sort_order=excluded.sort_order;

-- Relax the football-only constraint on default_rules_code so non-football sports
-- may use generic rules without violating the "football => football rule" bicondition.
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

insert into private.sport_registration_rules(
  sport_id,sport_key,registration_policy,tournament_format,
  team_size,squad_min,squad_max,requires_sport_profile,requires_position,
  supports_female,default_rules_code
)
select s.id,'baloot','team_only','team'::public.tournament_format,
       2,2,2,false,false,false,'generic_knockout'
from public.sports s
where s.key='baloot'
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
  default_rules_code=excluded.default_rules_code;

-- Create the 2026 men's Baloot tournament (idempotent by season/sport/division).
insert into public.tournaments(
  sport_id,name_ar,name_en,format,team_size,squad_min,squad_max,
  registration_policy,allow_free_agent,rules_code,rules_version,
  gender_division,season_year,status,registration_open,roster_locked,
  cover_emoji,format_meta
)
select s.id,'بطولة البلوت للرجال','Baloot Men Tournament',
       'team'::public.tournament_format,2,2,2,
       'team_only',false,'generic_knockout',1,
       'male',2026,'upcoming',true,false,
       '🃏','{}'::jsonb
from public.sports s
where s.key='baloot'
  and not exists(
    select 1 from public.tournaments t
    where t.sport_id=s.id and t.gender_division='male' and t.season_year=2026
  );
