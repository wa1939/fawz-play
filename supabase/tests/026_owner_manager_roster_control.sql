begin;
select plan(78);
grant select on public.tournament_participants,
  public.tournament_roster_reservations
to authenticated;

select has_function(
  'private','can_manage_team_roster',array['uuid','uuid'],
  'owner/manager roster authorization helper exists'
);
select has_function(
  'public','fill_football_roster_vacancy',
  array['uuid','bigint','uuid','text','text'],
  'Football vacancy fill command exists'
);
select has_function(
  'public','remove_football_roster_member',
  array['uuid','bigint','text','uuid'],
  'Football roster removal command exists'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.fill_football_roster_vacancy(uuid,bigint,uuid,text,text)',
    'execute'
  ),
  'authenticated managers can reach the guarded vacancy command'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.remove_football_roster_member(uuid,bigint,text,uuid)',
    'execute'
  ),
  'authenticated managers can reach the guarded removal command'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.fill_football_roster_vacancy(uuid,bigint,uuid,text,text)',
    'execute'
  ) and not has_function_privilege(
    'anon',
    'public.remove_football_roster_member(uuid,bigint,text,uuid)',
    'execute'
  ),
  'anonymous callers cannot mutate Football rosters'
);
select col_not_null(
  'public','tournament_teams','owner_user_id',
  'every team has a durable owner'
);
select is(
  (select count(*)::integer from public.tournament_teams where owner_user_id is null),
  0,
  'the final ownership migration leaves no null owners'
);
select ok(
  to_regprocedure(
    'private.assert_membership_assignment(uuid,uuid,text,text,uuid)'
  ) is null
  and to_regprocedure(
    'private.assert_membership_assignment(uuid,uuid,text,text,uuid,uuid)'
  ) is not null,
  'only the reservation-aware six-argument membership guard remains'
);
select ok(
  to_regprocedure('public.create_team_with_members(uuid,text,uuid[])') is null,
  'obsolete ownerless bulk team creation is absent'
);

create temporary table roster_control_users as
select * from (
  values
    ('owner'::text,tests.create_user('roster-control-owner@example.test','male')),
    ('manager',tests.create_user('roster-control-manager@example.test','male')),
    ('coach',tests.create_user('roster-control-coach@example.test','male')),
    ('player02',tests.create_user('roster-control-player02@example.test','male')),
    ('player03',tests.create_user('roster-control-player03@example.test','male')),
    ('player04',tests.create_user('roster-control-player04@example.test','male')),
    ('player05',tests.create_user('roster-control-player05@example.test','male')),
    ('player06',tests.create_user('roster-control-player06@example.test','male')),
    ('player07',tests.create_user('roster-control-player07@example.test','male')),
    ('player08',tests.create_user('roster-control-player08@example.test','male')),
    ('player09',tests.create_user('roster-control-player09@example.test','male')),
    ('player10',tests.create_user('roster-control-player10@example.test','male')),
    ('player11',tests.create_user('roster-control-player11@example.test','male')),
    ('player12',tests.create_user('roster-control-player12@example.test','male')),
    ('player13',tests.create_user('roster-control-player13@example.test','male')),
    ('player14',tests.create_user('roster-control-player14@example.test','male')),
    ('spare',tests.create_user('roster-control-spare@example.test','male')),
    ('outsider',tests.create_user('roster-control-outsider@example.test','male')),
    ('inactive_manager',tests.create_user('roster-control-inactive-manager@example.test','male')),
    ('female',tests.create_user('roster-control-female@example.test','female')),
    ('admin',tests.create_user('roster-control-admin@example.test','male')),
    ('coach_owner',tests.create_user('roster-control-coach-owner@example.test','male')),
    ('manager_owner',tests.create_user('roster-control-manager-owner@example.test','male')),
    ('withdrawn_owner',tests.create_user('roster-control-withdrawn-owner@example.test','male'))
) fixture(label,user_id);

update public.profiles profile
set activated_at=case when fixture.label='inactive_manager' then null else now() end,
    project_start_date=current_date-interval '1 year'
from roster_control_users fixture
where profile.id=fixture.user_id;
select tests.grant_role(user_id,'admin')
from roster_control_users where label='admin';

create temporary table roster_control_athlete_ids as
select fixture.label,fixture.user_id,athlete.id as athlete_id
from roster_control_users fixture
join public.profiles profile on profile.id=fixture.user_id
join public.invited_guests athlete
  on lower(trim(athlete.email))=lower(trim(profile.email));

create temporary table roster_control_inactive as
select tests.create_invited_athlete(
  'roster-control-inactive-player@example.test','male','Inactive Replacement'
) as athlete_id;

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy,
  registration_open,registration_deadline,roster_locked,version
)
values
  ('26000000-0000-4000-8000-000000000001',
   (select id from public.sports where key='football'),
   'Roster Control Football','team',11,16,16,true,18,'upcoming',
   'football_balanced_league_playoffs',2097,'male','team_or_free_agent',
   true,now()+interval '30 days',false,0),
  ('26000000-0000-4000-8000-000000000002',
   (select id from public.sports where key='football'),
   'Owner Role Fixtures','team',11,16,16,true,18,'upcoming',
   'football_balanced_league_playoffs',2098,'male','team_or_free_agent',
   true,now()+interval '30 days',false,0),
  ('26000000-0000-4000-8000-000000000003',
   (select id from public.sports where key='padel'),
   'Ownership Writer Control','team',2,2,2,false,16,'upcoming',
   'padel_groups_knockout',2099,'male','team_only',
   true,now()+interval '30 days',false,0);

create temporary table roster_control_context as
select
  '26000000-0000-4000-8000-000000000001'::uuid as tournament_id,
  '26000000-0000-4000-8000-000000000101'::uuid as team_id,
  (select user_id from roster_control_users where label='owner') as owner_id,
  (select user_id from roster_control_users where label='manager') as manager_id,
  (select user_id from roster_control_users where label='coach') as coach_id,
  (select user_id from roster_control_users where label='player02') as ordinary_player_id,
  (select user_id from roster_control_users where label='admin') as admin_id,
  (select user_id from roster_control_users where label='outsider') as outsider_id,
  (select user_id from roster_control_users where label='inactive_manager') as inactive_manager_id,
  (select athlete_id from roster_control_athlete_ids where label='inactive_manager') as inactive_manager_athlete_id,
  (select athlete_id from roster_control_inactive) as inactive_player_athlete_id;

insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select team_id,tournament_id,'Roster Control FC',owner_id,owner_id,'team',false,0
from roster_control_context;

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  context.tournament_id,
  fixture.user_id,
  context.team_id,
  false,
  case
    when fixture.label='owner' then 'starter'
    when fixture.label like 'player%' then 'substitute'
    when fixture.label='coach' then 'coach'
    when fixture.label='manager' then 'manager'
  end,
  case
    when fixture.label='owner' then 'GK'
    when fixture.label like 'player%' then 'CB'
  end
from roster_control_users fixture
cross join roster_control_context context
where fixture.label in (
  'owner','manager','coach','player02','player03','player04','player05',
  'player06','player07','player08','player09','player10','player11','player12',
  'player13','player14'
);

-- Sparse teams prove that ownership authorization never depends on the
-- owner's current roster role. They are intentionally not readiness fixtures.
insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
values
  ('26000000-0000-4000-8000-000000000102','26000000-0000-4000-8000-000000000002',
   'Coach Owner',null,(select user_id from roster_control_users where label='coach_owner'),'team',false,0),
  ('26000000-0000-4000-8000-000000000103','26000000-0000-4000-8000-000000000002',
   'Manager Owner',null,(select user_id from roster_control_users where label='manager_owner'),'team',false,0),
  ('26000000-0000-4000-8000-000000000104','26000000-0000-4000-8000-000000000002',
   'Withdrawn Owner',null,(select user_id from roster_control_users where label='withdrawn_owner'),'team',false,0),
  ('26000000-0000-4000-8000-000000000105','26000000-0000-4000-8000-000000000002',
   'Inactive Manager Reservation',null,(select user_id from roster_control_users where label='outsider'),'team',false,0);

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
values
  ('26000000-0000-4000-8000-000000000002',
   (select user_id from roster_control_users where label='coach_owner'),
   '26000000-0000-4000-8000-000000000102',false,'coach',null),
  ('26000000-0000-4000-8000-000000000002',
   (select user_id from roster_control_users where label='manager_owner'),
   '26000000-0000-4000-8000-000000000103',false,'manager',null);

insert into public.tournament_roster_reservations(
  tournament_id,team_id,invited_guest_id,team_role,position,selected_by_user_id
)
values(
  '26000000-0000-4000-8000-000000000002',
  '26000000-0000-4000-8000-000000000105',
  (select inactive_manager_athlete_id from roster_control_context),
  'manager',null,
  (select user_id from roster_control_users where label='outsider')
);

create temporary table roster_control_reservation_targets(
  label text primary key,
  reservation_id uuid not null
);
insert into roster_control_reservation_targets(label,reservation_id)
select 'admin_initial',id
from public.tournament_roster_reservations
where team_id='26000000-0000-4000-8000-000000000105';

grant select on roster_control_users,roster_control_athlete_ids,
  roster_control_inactive,roster_control_context,
  roster_control_reservation_targets to authenticated;

select ok(private.can_manage_team_roster(
  (select team_id from roster_control_context),
  (select owner_id from roster_control_context)
),'a playing owner can manage the roster');
select ok(private.can_manage_team_roster(
  '26000000-0000-4000-8000-000000000102',
  (select user_id from roster_control_users where label='coach_owner')
),'an owner registered as coach can manage the roster');
select ok(private.can_manage_team_roster(
  '26000000-0000-4000-8000-000000000103',
  (select user_id from roster_control_users where label='manager_owner')
),'an owner registered as manager can manage the roster');
select ok(private.can_manage_team_roster(
  '26000000-0000-4000-8000-000000000104',
  (select user_id from roster_control_users where label='withdrawn_owner')
),'a withdrawn owner can still manage the roster');
select ok(private.can_manage_team_roster(
  (select team_id from roster_control_context),
  (select manager_id from roster_control_context)
),'the active manager can manage the roster');
select ok(private.can_manage_team_roster(
  (select team_id from roster_control_context),
  (select admin_id from roster_control_context)
),'an administrator can manage the roster');
select ok(not private.can_manage_team_roster(
  (select team_id from roster_control_context),
  (select coach_id from roster_control_context)
),'a coach cannot manage the roster');
select ok(not private.can_manage_team_roster(
  (select team_id from roster_control_context),
  (select ordinary_player_id from roster_control_context)
),'an ordinary player cannot manage the roster');
select ok(not private.can_manage_team_roster(
  '26000000-0000-4000-8000-000000000105',
  (select inactive_manager_id from roster_control_context)
),'an inactive manager reservation cannot manage the roster');
select ok(not private.can_manage_team_roster(
  (select team_id from roster_control_context),
  (select outsider_id from roster_control_context)
),'an unrelated athlete cannot manage the roster');

select tests.authenticate_as(user_id)
from roster_control_users where label='coach_owner';
select lives_ok(
  format(
    'select public.remove_football_roster_member(%L,0,%L,%L)',
    '26000000-0000-4000-8000-000000000102','participant',
    (select id from public.tournament_participants
     where team_id='26000000-0000-4000-8000-000000000102')
  ),
  'an owner can remove an active coach participant'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_participants
   where team_id='26000000-0000-4000-8000-000000000102'),
  0,
  'coach removal deletes the tournament participant'
);

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
values(
  '26000000-0000-4000-8000-000000000002',
  (select user_id from roster_control_users where label='player03'),
  '26000000-0000-4000-8000-000000000102',false,'starter','GK'
);
select tests.authenticate_as(user_id)
from roster_control_users where label='coach_owner';
select lives_ok(
  format(
    'select public.transfer_team_captain(%L,%L,1)',
    '26000000-0000-4000-8000-000000000102',
    (select user_id from roster_control_users where label='player03')
  ),
  'a withdrawn owner can transfer captaincy to an active playing participant'
);
reset role;
select is(
  (select row(captain_user_id,owner_user_id)::text
   from public.tournament_teams
   where id='26000000-0000-4000-8000-000000000102'),
  (select row(
      (select user_id from roster_control_users where label='player03'),
      (select user_id from roster_control_users where label='coach_owner')
    )::text),
  'captain transfer changes only captain and preserves the owner'
);

select tests.authenticate_as(user_id)
from roster_control_users where label='manager_owner';
select lives_ok(
  format(
    'select public.remove_football_roster_member(%L,0,%L,%L)',
    '26000000-0000-4000-8000-000000000103','participant',
    (select id from public.tournament_participants
     where team_id='26000000-0000-4000-8000-000000000103')
  ),
  'an owner can remove an active manager participant'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_participants
   where team_id='26000000-0000-4000-8000-000000000103'),
  0,
  'manager removal deletes the tournament participant'
);

select tests.authenticate_as(admin_id) from roster_control_context;
select lives_ok(
  format(
    'select public.remove_football_roster_member(%L,0,%L,%L)',
    '26000000-0000-4000-8000-000000000105','reservation',
    (select reservation_id from roster_control_reservation_targets
     where label='admin_initial')
  ),
  'an administrator can mutate a Football reservation'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_roster_reservations
   where team_id='26000000-0000-4000-8000-000000000105'),
  0,
  'administrator removal deletes only the targeted reservation'
);

update public.tournament_teams set is_locked=true
where id=(select team_id from roster_control_context);
select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,0,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='spare'),
    'player','CB'
  ),
  '55000','FAWZ_ROSTER_LOCKED',
  'a per-team lock blocks vacancy filling'
);
reset role;
update public.tournament_teams set is_locked=false
where id=(select team_id from roster_control_context);

select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,0,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='spare'),
    'player','CB'
  ),
  '23514','FAWZ_FOOTBALL_ROSTER_OVER_CAP',
  'a full player role cannot be overfilled'
);
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,0,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='spare'),
    'keeper','GK'
  ),
  '22023','FAWZ_VALIDATION_FAILED',
  'vacancy fill rejects an unknown role'
);
select lives_ok(
  format(
    'select public.remove_football_roster_member(%L,0,%L,%L)',
    (select team_id from roster_control_context),'participant',
    (select id from public.tournament_participants
     where tournament_id=(select tournament_id from roster_control_context)
       and user_id=(select ordinary_player_id from roster_control_context))
  ),
  'the owner can remove an active player'
);
reset role;
select is(
  (select row(team_id,is_free_agent,team_role,position)::text
   from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select ordinary_player_id from roster_control_context)),
  row(null::uuid,true,null::text,'CB'::text)::text,
  'a removed player enters the free market and preserves position'
);
select tests.authenticate_as(owner_id) from roster_control_context;
select is(
  (select marketplace.position
   from public.get_free_agent_marketplace(
     '26000000-0000-4000-8000-000000000001'
   ) marketplace
   where marketplace.user_id=(select ordinary_player_id from roster_control_context)),
  'CB',
  'free-market projection preserves the tournament participant position'
);
reset role;
select is(
  (select version from public.tournament_teams
   where id=(select team_id from roster_control_context)),
  1::bigint,
  'player removal increments the team version exactly once'
);

select tests.authenticate_as(manager_id) from roster_control_context;
select lives_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,1,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select inactive_player_athlete_id from roster_control_context),
    'player','RB'
  ),
  'the active manager can reserve an inactive replacement'
);
reset role;
select is(
  (select row(team_role,position,link_status)::text
   from public.tournament_roster_reservations
   where team_id=(select team_id from roster_control_context)
     and invited_guest_id=(select inactive_player_athlete_id from roster_control_context)),
  row('substitute'::text,'RB'::text,'pending'::text)::text,
  'inactive vacancy fill creates only the intended positioned reservation'
);
select is(
  (select version from public.tournament_teams
   where id=(select team_id from roster_control_context)),
  2::bigint,
  'inactive vacancy fill increments the team version exactly once'
);

insert into roster_control_reservation_targets(label,reservation_id)
select 'inactive_player',id
from public.tournament_roster_reservations
where team_id=(select team_id from roster_control_context)
  and invited_guest_id=(select inactive_player_athlete_id from roster_control_context);

select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,1,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='spare'),
    'player','CB'
  ),
  '40001','FAWZ_STALE_VERSION',
  'vacancy fill rejects a stale team version'
);
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,2,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='owner'),
    'player','CB'
  ),
  '23505','FAWZ_ATHLETE_ALREADY_REGISTERED',
  'vacancy fill rejects a duplicate athlete'
);
select lives_ok(
  format(
    'select public.remove_football_roster_member(%L,2,%L,%L)',
    (select team_id from roster_control_context),'reservation',
    (select reservation_id from roster_control_reservation_targets
     where label='inactive_player')
  ),
  'the owner can release an inactive reservation'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_roster_reservations
   where team_id=(select team_id from roster_control_context)
     and invited_guest_id=(select inactive_player_athlete_id from roster_control_context)),
  0,
  'reservation removal deletes only the reservation'
);
select is(
  (select version from public.tournament_teams
   where id=(select team_id from roster_control_context)),
  3::bigint,
  'reservation removal increments the team version exactly once'
);

select tests.authenticate_as(owner_id) from roster_control_context;
select lives_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,3,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='spare'),
    'player','LB'
  ),
  'an active athlete fills a real player vacancy immediately'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select user_id from roster_control_users where label='spare')
     and team_id=(select team_id from roster_control_context)
     and not is_free_agent and team_role in ('starter','substitute') and position='LB'),
  1,
  'active vacancy fill inserts one assigned participant'
);

select tests.authenticate_as(owner_id) from roster_control_context;
select lives_ok(
  format(
    'select public.remove_football_roster_member(%L,4,%L,%L)',
    (select team_id from roster_control_context),'participant',
    (select id from public.tournament_participants
     where tournament_id=(select tournament_id from roster_control_context)
       and user_id=(select user_id from roster_control_users where label='spare'))
  ),
  'the owner can reopen a player vacancy'
);
select lives_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,5,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='player02'),
    'player','CB'
  ),
  'a Football free agent fills the vacancy without an invitation'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select ordinary_player_id from roster_control_context)),
  1,
  'free-agent vacancy fill reuses rather than duplicates the participant row'
);
select is(
  (select row(team_id,is_free_agent,team_role,position)::text
   from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select ordinary_player_id from roster_control_context)),
  row((select team_id from roster_control_context),false,'substitute'::text,'CB'::text)::text,
  'the free agent becomes a positioned team member immediately'
);

select is(
  (
    select array_agg(argument_name order by ordinal_position)
    from pg_proc procedure
    cross join lateral unnest(procedure.proargnames,procedure.proargmodes)
      with ordinality as argument(argument_name,argument_mode,ordinal_position)
    where procedure.oid='public.get_free_agent_marketplace(uuid)'::regprocedure
      and argument.argument_mode='t'
  ),
  array[
    'participant_id','athlete_id','user_id','full_name_ar','full_name_en',
    'avatar_url','position','secondary_position','skill_level','years_playing',
    'preferred_side','availability','bio','endorsement_count','pending_invite_status'
  ]::text[],
  'free market adds only opaque athlete identity to its existing public fields'
);
select ok(
  (
    select not coalesce(procedure.proargnames,'{}'::text[]) && array[
      'email','telephone','phone','athlete_number','passport','travel'
    ]::text[]
    from pg_proc procedure
    where procedure.oid='public.get_free_agent_marketplace(uuid)'::regprocedure
  ),
  'free-market projection contains no contact or HR field'
);

select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,6,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select athlete_id from roster_control_athlete_ids where label='female'),
    'player','CB'
  ),
  '42501','FAWZ_DIVISION_MISMATCH',
  'vacancy fill rejects another division'
);
reset role;

update public.tournaments set registration_open=false
where id=(select tournament_id from roster_control_context);
select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,6,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select inactive_player_athlete_id from roster_control_context),
    'player','CB'
  ),
  '55000','FAWZ_REGISTRATION_CLOSED',
  'closed registration blocks replacement'
);
reset role;
update public.tournaments set registration_open=true,registration_deadline=now()-interval '1 day'
where id=(select tournament_id from roster_control_context);
select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,6,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select inactive_player_athlete_id from roster_control_context),
    'player','CB'
  ),
  '55000','FAWZ_DEADLINE_PASSED',
  'registration deadline blocks replacement'
);
reset role;
update public.tournaments set registration_deadline=now()+interval '30 days',roster_locked=true
where id=(select tournament_id from roster_control_context);
select tests.authenticate_as(owner_id) from roster_control_context;
select throws_ok(
  format(
    'select public.fill_football_roster_vacancy(%L,6,%L,%L,%L)',
    (select team_id from roster_control_context),
    (select inactive_player_athlete_id from roster_control_context),
    'player','CB'
  ),
  '55000','FAWZ_ROSTER_LOCKED',
  'roster lock blocks replacement'
);
reset role;
update public.tournaments set roster_locked=false
where id=(select tournament_id from roster_control_context);

-- The player owner self-withdraws while retaining ownership and management.
select tests.authenticate_as(owner_id) from roster_control_context;
select lives_ok(
  $$select public.leave_tournament_team('26000000-0000-4000-8000-000000000001')$$,
  'a player owner may withdraw without transferring ownership'
);
reset role;
select is(
  (select owner_user_id from public.tournament_teams
   where id=(select team_id from roster_control_context)),
  (select owner_id from roster_control_context),
  'owner_user_id remains unchanged after owner withdrawal'
);
select is(
  (select captain_user_id from public.tournament_teams
   where id=(select team_id from roster_control_context)),
  null::uuid,
  'departing playing captain is cleared without changing ownership'
);
select is(
  (select row(team_id,is_free_agent,team_role,position)::text
   from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select owner_id from roster_control_context)),
  row(null::uuid,true,null::text,'GK'::text)::text,
  'self-withdrawing player enters the free market with position preserved'
);

select tests.authenticate_as(owner_id) from roster_control_context;
select is(
  public.get_registration_state('26000000-0000-4000-8000-000000000001')->>'team_id',
  null,
  'registration state team_id represents only active membership'
);
select is(
  public.get_registration_state('26000000-0000-4000-8000-000000000001')->>'managed_team_id',
  (select team_id::text from roster_control_context),
  'withdrawn owner registration state retains managed_team_id'
);
select ok(
  (public.get_registration_state('26000000-0000-4000-8000-000000000001')->'allowed_actions') ? 'manage_roster',
  'withdrawn owner retains the manage_roster action'
);
reset role;

update public.tournaments set registration_deadline=now()-interval '1 day'
where id=(select tournament_id from roster_control_context);
select tests.authenticate_as(owner_id) from roster_control_context;
select ok(
  not ((public.get_registration_state(
    '26000000-0000-4000-8000-000000000001'
  )->'allowed_actions') ? 'manage_roster'),
  'registration deadline removes the manage_roster action'
);
reset role;
update public.tournaments set registration_deadline=now()+interval '30 days'
where id=(select tournament_id from roster_control_context);
update public.tournament_teams set is_locked=true
where id=(select team_id from roster_control_context);
select tests.authenticate_as(owner_id) from roster_control_context;
select ok(
  not ((public.get_registration_state(
    '26000000-0000-4000-8000-000000000001'
  )->'allowed_actions') ? 'manage_roster'),
  'managed team lock removes the manage_roster action'
);
reset role;
update public.tournament_teams set is_locked=false
where id=(select team_id from roster_control_context);

select is(
  (select count(*)::integer
   from public.player_sport_profiles sport_profile
   where sport_profile.user_id in (
     (select coach_id from roster_control_context),
     (select manager_id from roster_control_context)
   )),
  0,
  'complete-roster coach and manager withdrawal fixtures have no sport profile'
);

select tests.authenticate_as(coach_id) from roster_control_context;
select lives_ok(
  $$select public.leave_tournament_team('26000000-0000-4000-8000-000000000001')$$,
  'coach self-withdrawal succeeds'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select coach_id from roster_control_context)),
  0,
  'coach self-withdrawal deletes tournament registration'
);

select tests.authenticate_as(manager_id) from roster_control_context;
select lives_ok(
  $$select public.unregister_from_tournament('26000000-0000-4000-8000-000000000001')$$,
  'manager self-withdrawal succeeds even though they can manage the roster'
);
reset role;
select is(
  (select count(*)::integer from public.tournament_participants
   where tournament_id=(select tournament_id from roster_control_context)
     and user_id=(select manager_id from roster_control_context)),
  0,
  'manager self-withdrawal deletes tournament registration'
);

-- Rebuild combined vacancies with reservations for readiness semantics.
insert into public.tournament_roster_reservations(
  tournament_id,team_id,invited_guest_id,team_role,position,selected_by_user_id
)
values
  ((select tournament_id from roster_control_context),(select team_id from roster_control_context),
   (select inactive_player_athlete_id from roster_control_context),'starter','GK',
   (select owner_id from roster_control_context)),
  ((select tournament_id from roster_control_context),(select team_id from roster_control_context),
   (select inactive_manager_athlete_id from roster_control_context),'manager',null,
   (select owner_id from roster_control_context));
insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
values(
  (select tournament_id from roster_control_context),
  (select user_id from roster_control_users where label='coach_owner'),
  (select team_id from roster_control_context),false,'coach',null
);

select lives_ok(
  format('select private.assert_roster_ready(%L)',(select team_id from roster_control_context)),
  'combined active and reserved 14/1/1 roster is ready'
);
update public.tournaments set registration_open=false,roster_locked=true
where id=(select tournament_id from roster_control_context);
select tests.authenticate_as(admin_id) from roster_control_context;
select is(
  (select details->>'inactive_count'
   from public.get_tournament_readiness('26000000-0000-4000-8000-000000000001')
   where code='INACTIVE_ROSTER_MEMBERS' and entity_id=(select team_id from roster_control_context)),
  '2',
  'readiness reports the exact inactive roster count as information'
);
select is(
  (select severity
   from public.get_tournament_readiness('26000000-0000-4000-8000-000000000001')
   where code='INACTIVE_ROSTER_MEMBERS' and entity_id=(select team_id from roster_control_context)),
  'info',
  'inactive roster members are informational rather than blocking'
);
select is(
  (select count(*)::integer
   from public.get_tournament_readiness('26000000-0000-4000-8000-000000000001')
   where code='FOOTBALL_ROSTER_COMPOSITION' and entity_id=(select team_id from roster_control_context)),
  0,
  'complete combined roster has no composition blocker'
);
reset role;

delete from public.tournament_roster_reservations
where team_id=(select team_id from roster_control_context)
  and team_role='manager';
select tests.authenticate_as(admin_id) from roster_control_context;
select is(
  (select details->>'managers'
   from public.get_tournament_readiness('26000000-0000-4000-8000-000000000001')
   where code='FOOTBALL_ROSTER_COMPOSITION' and entity_id=(select team_id from roster_control_context)),
  '0',
  'a real combined-roster vacancy blocks readiness'
);
reset role;

-- Static writer and active-only safety contracts complement the lifecycle
-- assertions above and protect cached/non-Football paths.
select ok(
  (
    select pg_get_functiondef('public.register_for_tournament(uuid,text)'::regprocedure)
      ~ 'owner_user_id'
      and pg_get_functiondef('public.create_team(uuid,jsonb)'::regprocedure)
      ~ 'owner_user_id'
      and pg_get_functiondef(
        'public.admin_form_free_agent_teams(uuid,bigint,uuid[],text)'::regprocedure
      ) ~ 'owner_user_id'
  ),
  'every live generic or admin team writer supplies an explicit owner'
);
select ok(
  (
    select pg_get_functiondef(
      'public.transfer_team_captain(uuid,uuid,bigint)'::regprocedure
    ) ~ 'private.can_manage_team_roster'
      and pg_get_functiondef(
        'public.transfer_team_captain(uuid,uuid,bigint)'::regprocedure
      ) !~ 'owner_user_id\s*='
  ),
  'captain transfer uses roster managers and never transfers ownership'
);
select ok(
  (
    select pg_get_functiondef(
      'public.admin_publish_match_lineup(uuid,uuid,bigint,jsonb)'::regprocedure
    ) !~ 'tournament_roster_reservations'
      and pg_get_functiondef(
        'public.admin_upsert_match_event(uuid,bigint,uuid,jsonb)'::regprocedure
      ) !~ 'tournament_roster_reservations'
  ),
  'lineups and match events remain restricted to active participants'
);
insert into public.tournament_teams(
  id,tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
values(
  '26000000-0000-4000-8000-000000000106',
  '26000000-0000-4000-8000-000000000003',
  'First Owned Team',
  (select user_id from roster_control_users where label='outsider'),
  (select user_id from roster_control_users where label='outsider'),
  'team',false,1
);
select throws_ok(
  $$insert into public.tournament_teams(
      tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
    ) values(
      '26000000-0000-4000-8000-000000000003','Second Owned Team',
      (select user_id from roster_control_users where label='outsider'),
      (select user_id from roster_control_users where label='outsider'),
      'team',false,1
    )$$,
  '23505',
  'duplicate key value violates unique constraint "tournament_teams_tournament_id_owner_user_id_key"',
  'one actor cannot own two teams in one tournament'
);

select * from finish();
rollback;
