begin;
select plan(9);

select has_column('public','invited_guests','id','imported athletes have opaque IDs');
select col_is_unique('public','invited_guests','id','opaque athlete IDs are unique');
select has_column('public','tournament_teams','owner_user_id','teams have explicit owners');
select has_table('public','tournament_roster_reservations','inactive roster reservations exist');
select columns_are(
  'public','tournament_roster_reservations',
  array['id','tournament_id','team_id','invited_guest_id','team_role','position',
        'selected_by_user_id','link_status','link_error_code','created_at','updated_at'],
  'reservation columns are explicit'
);
select ok(
  not has_table_privilege('authenticated','public.tournament_roster_reservations','insert'),
  'authenticated users cannot insert reservations directly'
);
select ok(
  not has_table_privilege('authenticated','public.invited_guests','select'),
  'raw athlete contacts remain private'
);
select is(
  (select count(*)::integer from public.tournament_teams where owner_user_id is null),
  0,
  'existing teams are backfilled with owners'
);

create temporary table football_reservation_position_fixture as
select
  tests.create_user('reservation-position-owner@example.test','male') as owner_user_id,
  tests.create_invited_athlete('reservation-position-player@example.test','male') as invited_guest_id;

update public.profiles profile
set activated_at=now(),project_start_date=current_date-interval '1 year'
from football_reservation_position_fixture fixture
where profile.id=fixture.owner_user_id;

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
values(
  '24000000-0000-4000-8000-000000000001',
  (select id from public.sports where key='football'),
  'Reservation Position Contract Fixture','team',11,16,16,true,
  18,'upcoming','football_balanced_league_playoffs',2095,'male','team_or_free_agent'
);

insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select
  '24000000-0000-4000-8000-000000000002',
  '24000000-0000-4000-8000-000000000001',
  'Reservation Position FC',owner_user_id,owner_user_id,'team',false,0
from football_reservation_position_fixture;

-- Exercise the table constraint directly, independently of the Task 2 write
-- trigger that will add higher-level roster validation later in this migration.
alter table public.tournament_roster_reservations disable trigger user;
select throws_ok(
  $$insert into public.tournament_roster_reservations(
      tournament_id,team_id,invited_guest_id,team_role,position,selected_by_user_id
    )
    select
      '24000000-0000-4000-8000-000000000001',
      '24000000-0000-4000-8000-000000000002',
      invited_guest_id,'starter',null,owner_user_id
    from football_reservation_position_fixture$$,
  '23514',
  'new row for relation "tournament_roster_reservations" violates check constraint "tournament_roster_reservations_position_check"',
  'player reservations require a non-null canonical position'
);
alter table public.tournament_roster_reservations enable trigger user;

select * from finish();
rollback;
