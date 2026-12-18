begin;
select plan(55);
grant select on public.tournament_teams to authenticated;

select is((select count(*)::integer from private.sport_registration_rules),10,'ten active sports own registration rules');
-- 20260807170717 moved tennis and bowling to individual registration: the four remaining team-only rules are exact.
select is((select count(*)::integer from private.sport_registration_rules where registration_policy='team_only'),4,'four team sports require team registration (tennis and bowling became individual in 20260807170717)');
select is((select array_agg(sport_key order by sport_key) from private.sport_registration_rules where registration_policy='team_only'),array['baloot','cricket','padel','volleyball'],'team-only sports are exactly baloot, cricket, padel and volleyball');
select is((select array_agg(sport_key order by sport_key) from private.sport_registration_rules where sport_key in ('tennis','bowling') and registration_policy='individual'),array['bowling','tennis'],'tennis and bowling register individuals');
select is((select count(*)::integer from private.sport_registration_rules where registration_policy='team_or_free_agent'),1,'only Football supports free players');
select is((select count(*)::integer from private.sport_registration_rules where registration_policy='individual'),5,'five individual competitions register directly (table tennis, FIFA, Tekken, plus tennis and bowling since 20260807170717)');
select ok(exists(select 1 from private.sport_registration_rules where sport_key='bowling' and supports_female and not supports_male),'Bowling is an active women-only rule');
select is((select registration_policy from private.sport_registration_rules where sport_key='football'),'team_or_free_agent','Football owns the final free-player policy');
select is((select registration_policy from private.sport_registration_rules where sport_key='padel'),'team_only','Padel owns the final team-only policy');
select is((select supports_female from private.sport_registration_rules where sport_key='football'),false,'Football does not support a women division');
select is((select supports_female from private.sport_registration_rules where sport_key='padel'),true,'Padel supports a women division');
-- 20260809101938 made profile gender optional (self-declared later); roster and tournament gender stay required.
select col_is_null('public','profiles','gender','profile gender is optional (20260809101938)');
select col_not_null('public','invited_guests','gender','roster gender is required');
select col_not_null('public','tournaments','gender_division','tournament division is required');
select col_not_null('public','tournaments','registration_policy','registration policy is required');
select col_not_null('public','tournaments','season_year','season is required');
-- 20260728104509 (re-affirmed by 20260812094330) grants authenticated SELECT, UPDATE on public.profiles so players declare their own division.
select ok(has_column_privilege('authenticated','public.profiles','gender','update'),'athletes declare their own division: profiles.gender is updatable by the owner (20260728104509)');
select ok(has_table_privilege('authenticated','public.profiles','update'),'profiles table update privilege is the source of the gender column privilege');
select ok(not has_function_privilege('authenticated','private.split_2026_tournaments_by_gender(text,jsonb)','execute'),'split helper remains owner-only');
select ok(not has_function_privilege('service_role','private.split_2026_tournaments_by_gender(text,jsonb)','execute'),'service role cannot split tournaments');
select has_function('private','apply_final_tournament_catalogue',array[]::text[],'production catalogue wrapper exists');
select ok(
  not has_function_privilege('anon','private.apply_final_tournament_catalogue()','execute')
  and not has_function_privilege('authenticated','private.apply_final_tournament_catalogue()','execute')
  and not has_function_privilege('service_role','private.apply_final_tournament_catalogue()','execute'),
  'catalogue wrapper remains owner-only'
);
select ok(
  not has_function_privilege('anon','private.apply_final_tournament_catalogue(text)','execute')
  and not has_function_privilege('authenticated','private.apply_final_tournament_catalogue(text)','execute')
  and not has_function_privilege('service_role','private.apply_final_tournament_catalogue(text)','execute'),
  'parameterized catalogue helper remains owner-only'
);
select ok(not has_function_privilege('authenticated','public.get_release_maintenance_state()','execute'),'browser roles cannot inspect maintenance internals');
select ok(has_function_privilege('service_role','public.get_release_maintenance_state()','execute'),'trusted functions can read the maintenance flag');
select ok(has_function_privilege('authenticated','public.get_team_candidates(uuid,text,uuid,integer)','execute'),'captains can call the bounded candidate endpoint');
select is((select count(*)::integer from information_schema.table_privileges p join information_schema.views v on v.table_schema=p.table_schema and v.table_name=p.table_name where p.table_schema='public' and p.grantee in ('anon','authenticated','service_role') and p.privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')),0,'public views expose no API mutation grants');

create temporary table plan012_users as
select tests.create_user('plan012-admin@example.test','male') as admin_id,
       tests.create_user('plan012-male1@example.test','male') as male1_id,
       tests.create_user('plan012-male2@example.test','male') as male2_id,
       tests.create_user('plan012-female@example.test','female') as female_id;
grant select on plan012_users to authenticated;

update public.profiles p set activated_at=now(),project_start_date=current_date-interval '1 year'
from plan012_users u where p.id in (u.admin_id,u.male1_id,u.male2_id,u.female_id);
select tests.grant_role(admin_id,'admin') from plan012_users;

insert into public.player_sport_profiles(user_id,sport_id,position)
select user_id,(select id from public.sports where key='football'),'goalkeeper'
from plan012_users u cross join lateral unnest(array[u.male1_id,u.male2_id,u.female_id]) as ids(user_id);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
select '12000000-0000-4000-8000-000000000001'::uuid,(select id from public.sports where key='football'),'Football Men','team'::public.tournament_format,11,16,16,true,18,'upcoming'::public.tournament_status,'football_balanced_league_playoffs',2026,'male','team_or_free_agent'
union all
select '12000000-0000-4000-8000-000000000003'::uuid,(select id from public.sports where key='padel'),'Padel Men','team'::public.tournament_format,2,2,2,false,32,'upcoming'::public.tournament_status,'padel_groups_knockout',2026,'male','team_only'
union all
select '12000000-0000-4000-8000-000000000004'::uuid,(select id from public.sports where key='table_tennis'),'Table Tennis Men','solo'::public.tournament_format,1,1,1,false,64,'upcoming'::public.tournament_status,'generic_knockout',2026,'male','individual';

select throws_ok(
  $$insert into public.tournaments(sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,rules_code,season_year,gender_division,registration_policy)
    values((select id from public.sports where key='padel'),'Wrong matrix','team',2,2,2,true,'padel_groups_knockout',2027,'male','team_or_free_agent')$$,
  '23514','FAWZ_VALIDATION_FAILED: tournament does not match sport registration matrix',
  'wrong sport policy is rejected'
);
select throws_ok(
  $$insert into public.tournaments(sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,rules_code,season_year,gender_division,registration_policy)
    values((select id from public.sports where key='football'),'Duplicate','team',11,16,16,true,'football_balanced_league_playoffs',2026,'male','team_or_free_agent')$$,
  '23505',null,'same sport/division/season cannot be duplicated'
);

select tests.authenticate_as(male1_id) from plan012_users;
select throws_ok(
  $$select public.create_team('12000000-0000-4000-8000-000000000001',jsonb_build_object('name','Direct FC','role','starter','position','goalkeeper','crest_url',null,'club_code',null))$$,
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football team creation requires the complete-roster command'
);
reset role;
select is((select count(*)::integer from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),0,'rejected legacy creation leaves no partial Football team');
select is((select count(*)::integer from public.tournament_participants where tournament_id='12000000-0000-4000-8000-000000000001'),0,'rejected legacy creation leaves no partial Football participant');

insert into public.tournament_teams(
  tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
)
select
  '12000000-0000-4000-8000-000000000001','Policy Fixture FC',male1_id,male1_id,'team',false,1
from plan012_users;

insert into public.tournament_participants(
  tournament_id,user_id,team_id,is_free_agent,team_role,position
)
select
  '12000000-0000-4000-8000-000000000001',member.user_id,team.id,false,'starter','goalkeeper'
from plan012_users fixture
cross join lateral unnest(array[fixture.male1_id,fixture.male2_id]) member(user_id)
join public.tournament_teams team
  on team.tournament_id='12000000-0000-4000-8000-000000000001';

select tests.authenticate_as(male1_id) from plan012_users;
select throws_ok(
  format(
    $$select * from public.get_team_candidates(%L,'male2',null,50)$$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001')
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy candidate lookup cannot extend a Football roster'
);
select throws_ok(
  format(
    $$select * from public.get_team_candidates(%L,'',null,50)$$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001')
  ),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy candidate lookup closes before exposing any Football directory row'
);
reset role;

select tests.authenticate_as(male1_id) from plan012_users;
select throws_ok(
  format($q$select public.send_team_invite(%L,1,%L,'starter','goalkeeper',null)$q$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),
    (select male2_id from plan012_users)),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED',
  'legacy Football invitations are disabled for same-division athletes'
);
select throws_ok(
  format($q$select public.send_team_invite(%L,1,%L,'starter','goalkeeper',null)$q$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),
    (select female_id from plan012_users)),
  '55000','FAWZ_COMPLETE_ROSTER_REQUIRED','legacy Football invitations are disabled before invitee lookup'
);
reset role;

select tests.authenticate_as(male2_id) from plan012_users;
select is(
  (select count(*)::integer from public.team_invites where tournament_id='12000000-0000-4000-8000-000000000001'),
  0,
  'rejected Football invitations leave no pending invite rows'
);
reset role;
select is((select count(*)::integer from public.tournament_participants where tournament_id='12000000-0000-4000-8000-000000000001' and team_id is not null),2,'direct policy fixture retains two assigned members');

select tests.authenticate_as(male1_id) from plan012_users;
select lives_ok(
  format($q$select public.transfer_team_captain(%L,%L,%s)$q$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),
    (select male2_id from plan012_users),
    (select version from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001')),
  'captaincy transfers optimistically to a same-team member'
);
reset role;
select is(
  (select captain_user_id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),
  (select male2_id from plan012_users),
  'captaincy transfer changes the playing captain without changing team ownership'
);

select tests.authenticate_as(male2_id) from plan012_users;
select throws_ok(
  format($q$select public.transfer_team_captain(%L,%L,2)$q$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),
    (select male1_id from plan012_users)),
  '42501','FAWZ_CAPTAIN_REQUIRED','the transferred Football captain cannot bypass stable owner authority'
);
reset role;

select tests.authenticate_as(male1_id) from plan012_users;
select throws_ok(
  format($q$select public.transfer_team_captain(%L,%L,%s)$q$,
    (select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),
    (select admin_id from plan012_users),
    (select version from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001')),
  '23514','FAWZ_NOT_ELIGIBLE','captaincy cannot transfer to a non-member'
);
reset role;

select tests.authenticate_as(male1_id) from plan012_users;
select lives_ok($$select public.leave_tournament_team('12000000-0000-4000-8000-000000000001')$$,'old captain can return to the Football free-player market after transfer');
reset role;
select is((select count(*)::integer from public.tournament_participants where tournament_id='12000000-0000-4000-8000-000000000001' and user_id=(select male1_id from plan012_users) and team_id is null and is_free_agent),1,'Football leave returns the former member to the free-player market');

select tests.authenticate_as(male2_id) from plan012_users;
select lives_ok($$select public.unregister_from_tournament('12000000-0000-4000-8000-000000000001')$$,'last playing captain can enter the free-player market without deleting the owner-managed team');
reset role;
select is((select count(*)::integer from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000001'),1,'last-member withdrawal preserves the empty team for its durable owner');

select tests.authenticate_as(male1_id) from plan012_users;
select throws_ok($$select public.register_for_tournament('12000000-0000-4000-8000-000000000003','free_agent')$$,'22023','FAWZ_MODE_NOT_ALLOWED','Padel rejects free-player registration');
select lives_ok($$select public.register_for_tournament('12000000-0000-4000-8000-000000000004','individual')$$,'Table Tennis creates an individual entrant');
reset role;
select is((select count(*)::integer from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000004' and entry_kind='individual'),1,'individual registration creates one competitor team');
select lives_ok($$select private.assert_roster_ready((select id from public.tournament_teams where tournament_id='12000000-0000-4000-8000-000000000004'))$$,'one-person entrant is roster-ready');

select tests.authenticate_as(female_id) from plan012_users;
select throws_ok($$select * from public.get_free_agent_marketplace('12000000-0000-4000-8000-000000000003')$$,'42501','FAWZ_DIVISION_MISMATCH','marketplace rejects opposite-division callers');
reset role;

select throws_ok(
  $$update public.tournaments set gender_division='female' where id='12000000-0000-4000-8000-000000000004'$$,
  '55000','FAWZ_TOURNAMENT_CLASSIFICATION_LOCKED','populated tournament classification is immutable'
);

select tests.authenticate_as(admin_id) from plan012_users;
select throws_ok(
  format($q$select * from public.admin_set_person_gender(%L,'female',(select updated_at from public.profiles where id=%L))$q$,(select male1_id from plan012_users),(select male1_id from plan012_users)),
  '23514','FAWZ_GENDER_CHANGE_CONFLICT: competition history exists','admin gender change rejects participation history'
);
select lives_ok(
  format($q$select * from public.admin_set_person_gender(%L,'male',(select updated_at from public.profiles where id=%L))$q$,(select female_id from plan012_users),(select female_id from plan012_users)),
  'admin can correct a dependency-free person gender'
);
reset role;
select is((select p.gender from public.profiles p,plan012_users u where p.id=u.female_id),(select ig.gender from public.invited_guests ig,plan012_users u where ig.email='plan012-female@example.test'),'admin correction keeps roster and profile synchronized');

select * from finish();
rollback;
