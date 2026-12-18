begin;
select plan(3);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
values(
  '18000000-0000-4000-8000-000000000001'::uuid,
  (select id from public.sports where key='football'),
  'Football Eligibility Fixture','team',11,16,16,true,
  18,'upcoming','football_balanced_league_playoffs',2029,'male','team_or_free_agent'
);

create temporary table football_eligibility_context as
select
  tests.create_user('internal-football-player@example.com') as internal_user_id,
  tests.create_user('new-project-football-player@example.test') as new_project_user_id,
  '18000000-0000-4000-8000-000000000001'::uuid as tournament_id;
grant select on football_eligibility_context to authenticated;

update public.profiles p
set activated_at=now(), project_start_date=null
from football_eligibility_context c
where p.id=c.internal_user_id;

update public.profiles p
set activated_at=now(), project_start_date=current_date-interval '2 months'
from football_eligibility_context c
where p.id=c.new_project_user_id;

insert into public.player_sport_profiles(user_id,sport_id,position)
select user_id,(select id from public.sports where key='football'),'goalkeeper'
from football_eligibility_context c
cross join lateral unnest(array[c.internal_user_id,c.new_project_user_id]) as ids(user_id);

select tests.authenticate_as((select internal_user_id from football_eligibility_context));

select lives_ok(
  format(
    'select public.register_for_tournament(%L::uuid,%L)',
    (select tournament_id from football_eligibility_context),
    'free_agent'
  ),
  'an activated internal athlete without a project start date can register for football'
);

reset role;
select tests.authenticate_as((select new_project_user_id from football_eligibility_context));

select throws_ok(
  format(
    'select public.register_for_tournament(%L::uuid,%L)',
    (select tournament_id from football_eligibility_context),
    'free_agent'
  ),
  '42501',
  'FAWZ_NOT_ELIGIBLE',
  'a project athlete with less than six months remains ineligible'
);

reset role;
select is(
  (
    select count(*)::integer
    from public.tournament_participants p
    join football_eligibility_context c on c.tournament_id=p.tournament_id
    where p.user_id=c.internal_user_id and p.is_free_agent
  ),
  1,
  'the eligible internal athlete is stored in the free-agent market'
);

select * from finish();
rollback;
