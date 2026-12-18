begin;
select plan(54);

select is((select count(*)::integer from private.sport_registration_rules),10,'ten active sports own registration rules');
select is((select count(*)::integer from private.sport_registration_rules where registration_policy='team_or_free_agent'),1,'only Football supports free players');
-- 20260807170717 moved tennis and bowling to individual registration after this catalogue was audited.
select is((select count(*)::integer from private.sport_registration_rules where registration_policy='team_only'),4,'four team sports require team registration (tennis and bowling became individual in 20260807170717)');
select is((select array_agg(sport_key order by sport_key) from private.sport_registration_rules where registration_policy='team_only'),array['baloot','cricket','padel','volleyball'],'team-only sports are exactly baloot, cricket, padel and volleyball');
select is((select count(*)::integer from private.sport_registration_rules where registration_policy='individual'),5,'five individual competitions register directly (table tennis, FIFA, Tekken, plus tennis and bowling since 20260807170717)');
select is(
  (select array_agg(sport_key order by sport_key) from private.sport_registration_rules where supports_female),
  array['bowling','esports_fifa','esports_tekken','padel','table_tennis','tennis']::text[],
  'only six sports support women divisions'
);
select is((select registration_policy from private.sport_registration_rules where sport_key='football'),'team_or_free_agent','Football owns the free-player policy');
select is((select squad_min from private.sport_registration_rules where sport_key='football'),16,'Football minimum roster is sixteen');
select is((select squad_max from private.sport_registration_rules where sport_key='football'),16,'Football maximum roster is sixteen');
select ok(exists(select 1 from public.sports where key='esports_tekken'),'Tekken exists as a separate sport');
select ok(exists(select 1 from private.sport_registration_rules where sport_key='bowling' and supports_female and not supports_male),'Bowling is an active women-only rule');
select ok(
  position(
    'f3e00e2c935a4272505b2702433f8aa17c73e2b89183f1550f9c763ee23b5855'
    in pg_get_functiondef('private.apply_final_tournament_catalogue()'::regprocedure)
  )>0,
  'production catalogue wrapper embeds the refreshed approved Cricket hash'
);

create temporary table final_catalogue_users as
select tests.create_user('final-catalogue-admin@example.test','male') as admin_id,
       tests.create_user('final-catalogue-football@example.test','male') as football_user_id,
       tests.create_user('final-catalogue-cricket@example.test','male') as cricket_user_id,
       tests.create_user('final-catalogue-padel@example.test','male') as padel_user_id;
grant select on final_catalogue_users to authenticated;
update public.profiles p set activated_at=now(),project_start_date=current_date-interval '1 year'
from final_catalogue_users u
where p.id in (u.admin_id,u.football_user_id,u.cricket_user_id,u.padel_user_id);
select tests.grant_role(admin_id,'admin') from final_catalogue_users;

select tests.authenticate_as(admin_id) from final_catalogue_users;
select results_eq(
  $$select sport_id,sport_key,name_ar,name_en,registration_policy,supports_female
    from public.get_admin_sport_registration_capabilities()$$,
  $$select s.id,v.sport_key,s.name_ar,s.name_en,v.registration_policy,v.supports_female
    from (values
      ('football','team_or_free_agent',false),
      ('padel','team_only',true),
      ('volleyball','team_only',false),
      ('tennis','individual',true),
      ('cricket','team_only',false),
      ('baloot','team_only',false),
      ('bowling','individual',true),
      ('table_tennis','individual',true),
      ('esports_fifa','individual',true),
      ('esports_tekken','individual',true)
    ) v(sport_key,registration_policy,supports_female)
    join public.sports s on s.key=v.sport_key
    order by s.sort_order,s.key$$,
  'admin capability RPC returns the exact ten sport rows'
);
select throws_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='football'),'name_en','Invalid Women Football','gender_division','female','season_year',2027),
    'football_balanced_league_playoffs','{}'::jsonb
  )$$,
  '23514','FAWZ_DIVISION_NOT_SUPPORTED','admin cannot create women Football'
);
select throws_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='volleyball'),'name_en','Invalid Women Volleyball','gender_division','female','season_year',2027),
    'volleyball_groups_knockout','{}'::jsonb
  )$$,
  '23514','FAWZ_DIVISION_NOT_SUPPORTED','admin cannot create women Volleyball'
);
select throws_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='cricket'),'name_en','Invalid Women Cricket','gender_division','female','season_year',2027),
    'generic_knockout',jsonb_build_object('score_label','Runs','result_kind','aggregate','draw_allowed',false,'best_of',1,'advancement_count',1)
  )$$,
  '23514','FAWZ_DIVISION_NOT_SUPPORTED','admin cannot create women Cricket'
);
select lives_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='padel'),'name_en','Valid Women Padel','gender_division','female','season_year',2027),
    'padel_groups_knockout','{}'::jsonb
  )$$,
  'admin can create women Padel'
);
select lives_ok(
  $$select public.admin_create_tournament(
    jsonb_build_object('sport_id',(select id from public.sports where key='esports_tekken'),'name_en','Valid Women Tekken','gender_division','female','season_year',2027),
    'generic_knockout',jsonb_build_object('score_label','Games','result_kind','aggregate','draw_allowed',false,'best_of',3,'advancement_count',1)
  )$$,
  'admin can create women Tekken'
);
reset role;

select throws_ok(
  $$insert into public.tournaments(
      sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
      rules_code,season_year,gender_division,registration_policy
    ) values(
      (select id from public.sports where key='volleyball'),'Direct Invalid Women Volleyball',
      'team',6,6,6,false,'volleyball_groups_knockout',2028,'female','team_only'
    )$$,
  '23514','FAWZ_DIVISION_NOT_SUPPORTED','table trigger rejects unsupported women divisions'
);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  rules_code,season_year,gender_division,registration_policy
)
values(
  '21000000-0000-4000-8000-000000000100'::uuid,
  (select id from public.sports where key='football'),'Populated Men Football',
  'team',11,16,16,true,'football_balanced_league_playoffs',2028,'male','team_or_free_agent'
);
insert into public.tournament_participants(tournament_id,user_id,is_free_agent,team_role,position)
select '21000000-0000-4000-8000-000000000100',football_user_id,true,'starter','goalkeeper'
from final_catalogue_users;
select throws_ok(
  $$update public.tournaments
    set gender_division='female'
    where id='21000000-0000-4000-8000-000000000100'$$,
  '23514','FAWZ_DIVISION_NOT_SUPPORTED','populated men Football cannot be changed to women Football'
);

alter table public.tournaments disable trigger validate_tournament_matrix;
delete from public.tournaments
where season_year=2026
  and sport_id=(select id from public.sports where key='baloot');
delete from private.sport_registration_rules where sport_key='baloot';
-- The women's bowling tournament and rule were added after the audited 2026 source
-- (20260804100000). They are not part of the historical fixture this suite exercises,
-- so they are isolated here (transaction-scoped) exactly like the retired baloot rows.
delete from public.tournaments
where season_year=2026
  and sport_id=(select id from public.sports where key='bowling');
delete from private.sport_registration_rules where sport_key='bowling';
-- 20260807170717 later moved tennis to individual/solo; the audited catalogue matrix
-- below still models tennis as a two-player team sport, so the historical rule is
-- restored for this transaction only (rolled back with the suite).
update private.sport_registration_rules
   set registration_policy='team_only', tournament_format='team', team_size=2, squad_min=2, squad_max=2
 where sport_key='tennis';
insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy,
  registration_open,roster_locked
)
select
  v.id,s.id,v.name_en,v.format::public.tournament_format,v.team_size,v.squad_min,v.squad_max,
  v.allow_free_agent,32,'upcoming'::public.tournament_status,v.rules_code,2026,v.gender_division,
  v.registration_policy,true,false
from (values
  ('21000000-0000-4000-8000-000000000001'::uuid,'football','Legacy Football Men','team',11,12,16,false,'football_balanced_league_playoffs','male','team_only'),
  ('21000000-0000-4000-8000-000000000002'::uuid,'football','Legacy Football Women','team',11,12,16,false,'football_balanced_league_playoffs','female','team_only'),
  ('21000000-0000-4000-8000-000000000003'::uuid,'padel','Legacy Padel Men','team',2,2,2,true,'padel_groups_knockout','male','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000004'::uuid,'padel','Legacy Padel Women','team',2,2,2,true,'padel_groups_knockout','female','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000005'::uuid,'volleyball','Legacy Volleyball Men','team',6,6,6,true,'volleyball_groups_knockout','male','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000006'::uuid,'volleyball','Legacy Volleyball Women','team',6,6,6,true,'volleyball_groups_knockout','female','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000007'::uuid,'tennis','Legacy Tennis Men','team',2,2,2,true,'generic_knockout','male','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000008'::uuid,'tennis','Legacy Tennis Women','team',2,2,2,true,'generic_knockout','female','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000009'::uuid,'cricket','Legacy Cricket Men','team',11,11,11,true,'generic_knockout','male','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000010'::uuid,'cricket','Legacy Cricket Women','team',11,11,11,true,'generic_knockout','female','team_or_free_agent'),
  ('21000000-0000-4000-8000-000000000011'::uuid,'table_tennis','Legacy Table Tennis Men','solo',1,1,1,false,'generic_knockout','male','individual'),
  ('21000000-0000-4000-8000-000000000012'::uuid,'table_tennis','Legacy Table Tennis Women','solo',1,1,1,false,'generic_knockout','female','individual'),
  ('21000000-0000-4000-8000-000000000013'::uuid,'esports_fifa','Legacy FIFA Men','solo',1,1,1,false,'generic_knockout','male','individual'),
  ('21000000-0000-4000-8000-000000000014'::uuid,'esports_fifa','Legacy FIFA Women','solo',1,1,1,false,'generic_knockout','female','individual')
) v(id,sport_key,name_en,format,team_size,squad_min,squad_max,allow_free_agent,rules_code,gender_division,registration_policy)
join public.sports s on s.key=v.sport_key;
alter table public.tournaments enable trigger validate_tournament_matrix;

insert into public.tournament_participants(
  id,tournament_id,user_id,is_free_agent,team_id,team_role,position,registered_at
)
select
  '21000000-0000-4000-8000-000000000201'::uuid,
  '21000000-0000-4000-8000-000000000009'::uuid,
  cricket_user_id,true,null,'starter',null,'2026-07-18 00:00:00+00'::timestamptz
from final_catalogue_users;

create temporary table final_catalogue_context as
select
  encode(extensions.digest(convert_to(jsonb_build_object(
    'id',p.id,
    'user_id',p.user_id,
    'tournament_id',p.tournament_id,
    'is_free_agent',p.is_free_agent,
    'team_id',p.team_id,
    'team_role',p.team_role,
    'registered_at',p.registered_at
  )::text,'UTF8'),'sha256'),'hex') as approved_hash,
  to_jsonb(p) as approved_snapshot,
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year=2026) as source_2026_ids,
  (select array_agg(t.id order by t.id)
   from public.tournaments t
   where t.season_year=2026
     and t.id not in (
       '21000000-0000-4000-8000-000000000002',
       '21000000-0000-4000-8000-000000000006',
       '21000000-0000-4000-8000-000000000010'
     )) as surviving_2026_ids,
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year in (2027,2028)) as future_fixture_ids,
  (select count(*) from auth.users) as auth_user_count,
  (select count(*) from public.profiles) as profile_count,
  (select count(*) from public.user_roles where role='admin') as admin_role_count
from public.tournament_participants p
where p.id='21000000-0000-4000-8000-000000000201';

select throws_ok(
  $statement$
  do $body$
  begin
    delete from public.tournaments
    where id='21000000-0000-4000-8000-000000000006';
    perform private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context));
  end;
  $body$
  $statement$,
  'P0001','final catalogue: expected audited 14-row source',
  'catalogue helper rejects a missing affected source tournament'
);
select ok(
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year=2026)
    =(select source_2026_ids from final_catalogue_context)
  and (select count(*) from private.final_catalogue_retirement_audit)=0
  and exists(select 1 from public.tournament_participants where id='21000000-0000-4000-8000-000000000201'),
  'missing source-count drift rolls back without partial writes'
);

select throws_ok(
  $statement$
  do $body$
  begin
    insert into public.tournaments(
      id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
      status,rules_code,season_year,gender_division,registration_policy,registration_open
    ) values(
      '21000000-0000-4000-8000-000000000015',
      (select id from public.sports where key='esports_tekken'),
      'Unexpected Tekken Men Source','solo',1,1,1,false,
      'upcoming','generic_knockout',2026,'male','individual',true
    );
    perform private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context));
  end;
  $body$
  $statement$,
  'P0001','final catalogue: expected audited 14-row source',
  'catalogue helper rejects an extra affected source tournament'
);
select ok(
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year=2026)
    =(select source_2026_ids from final_catalogue_context)
  and (select count(*) from private.final_catalogue_retirement_audit)=0
  and exists(select 1 from public.tournament_participants where id='21000000-0000-4000-8000-000000000201'),
  'extra source-count drift rolls back without partial writes'
);

alter table public.tournaments disable trigger validate_tournament_matrix;
update public.tournaments
set team_size=2
where id='21000000-0000-4000-8000-000000000013';
alter table public.tournaments enable trigger validate_tournament_matrix;
insert into public.tournament_teams(
  id,tournament_id,name,owner_user_id,entry_kind,version
)
select
  '21000000-0000-4000-8000-000000000303',
  '21000000-0000-4000-8000-000000000013',
  'Drifted FIFA Dependency',padel_user_id,'individual',1
from final_catalogue_users;
select throws_ok(
  $$select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context))$$,
  'P0001','final catalogue: contract-changing tournaments have dependencies (1)',
  'catalogue helper derives dependency guards for a drifted populated FIFA row'
);
select ok(
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year=2026)
    =(select source_2026_ids from final_catalogue_context)
  and (select team_size from public.tournaments where id='21000000-0000-4000-8000-000000000013')=2
  and exists(select 1 from public.tournament_teams where id='21000000-0000-4000-8000-000000000303')
  and (select count(*) from private.final_catalogue_retirement_audit)=0
  and exists(select 1 from public.tournament_participants where id='21000000-0000-4000-8000-000000000201'),
  'contract-dependency drift rolls back every catalogue mutation'
);
delete from public.tournament_teams where id='21000000-0000-4000-8000-000000000303';
alter table public.tournaments disable trigger validate_tournament_matrix;
update public.tournaments
set team_size=1
where id='21000000-0000-4000-8000-000000000013';
alter table public.tournaments enable trigger validate_tournament_matrix;

update public.tournaments
set prizes_en='Unapproved prize'
where id='21000000-0000-4000-8000-000000000013';
select throws_ok(
  $$select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context))$$,
  'P0001','final catalogue: prize values must remain null',
  'catalogue helper rejects a non-null legacy prize field'
);
select ok(
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year=2026)
    =(select source_2026_ids from final_catalogue_context)
  and (select prizes_en from public.tournaments where id='21000000-0000-4000-8000-000000000013')='Unapproved prize'
  and (select count(*) from private.final_catalogue_retirement_audit)=0
  and exists(select 1 from public.tournament_participants where id='21000000-0000-4000-8000-000000000201'),
  'prize drift rejection preserves the complete source state'
);
update public.tournaments
set prizes_en=null
where id='21000000-0000-4000-8000-000000000013';

alter table public.tournaments disable trigger validate_tournament_matrix;
insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  status,rules_code,season_year,gender_division,registration_policy,registration_open
) values(
  '21000000-0000-4000-8000-000000000016',
  (select id from public.sports where key='bowling'),
  'Unexpected Bowling Source','solo',1,1,1,false,
  'upcoming','generic_knockout',2027,'male','individual',true
);
alter table public.tournaments enable trigger validate_tournament_matrix;
select throws_ok(
  $$select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context))$$,
  'P0001','final catalogue: Bowling tournament exists',
  'catalogue helper rejects any Bowling tournament'
);
select ok(
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year=2026)
    =(select source_2026_ids from final_catalogue_context)
  and exists(select 1 from public.tournaments where id='21000000-0000-4000-8000-000000000016')
  and (select count(*) from private.final_catalogue_retirement_audit)=0
  and exists(select 1 from public.tournament_participants where id='21000000-0000-4000-8000-000000000201'),
  'Bowling drift rejection preserves the complete source state'
);
delete from public.tournaments where id='21000000-0000-4000-8000-000000000016';

insert into public.tournament_teams(
  id,tournament_id,name,owner_user_id,entry_kind,version
)
select
  '21000000-0000-4000-8000-000000000301'::uuid,
  '21000000-0000-4000-8000-000000000002'::uuid,
  'Dependency Team A',football_user_id,'team',1
from final_catalogue_users
union all
select
  '21000000-0000-4000-8000-000000000302'::uuid,
  '21000000-0000-4000-8000-000000000002'::uuid,
  'Dependency Team B',cricket_user_id,'team',1
from final_catalogue_users;
insert into public.tournament_tiebreak_resolutions(
  tournament_id,stage,standings_revision,resolution_revision,ordered_team_ids,reason
)
values(
  '21000000-0000-4000-8000-000000000002','manual','dependency-fixture',1,
  array['21000000-0000-4000-8000-000000000301'::uuid,'21000000-0000-4000-8000-000000000302'::uuid],
  'prove dynamic dependency discovery'
);
select throws_ok(
  $$select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context))$$,
  'P0001','final catalogue: retired women divisions are no longer empty (3)',
  'catalogue helper rejects a less-obvious retired-division dependency'
);
select is((select count(*)::integer from public.tournaments where season_year=2026),14,'dependency failure preserves the 14-row source catalogue');
select is((select count(*)::integer from private.final_catalogue_retirement_audit),0,'dependency failure leaves no retirement audit row');

delete from public.tournament_tiebreak_resolutions where standings_revision='dependency-fixture';
delete from public.tournament_teams where id in (
  '21000000-0000-4000-8000-000000000301','21000000-0000-4000-8000-000000000302'
);
insert into public.tournament_participants(
  id,tournament_id,user_id,is_free_agent,team_id,team_role,position,registered_at
)
select
  '21000000-0000-4000-8000-000000000202'::uuid,
  '21000000-0000-4000-8000-000000000003'::uuid,
  padel_user_id,true,null,'starter',null,'2026-07-18 00:01:00+00'::timestamptz
from final_catalogue_users;
select throws_ok(
  $$select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context))$$,
  'P0001','final catalogue: expected one non-Football free player',
  'catalogue helper rejects a second non-Football free player'
);
select is((select count(*)::integer from public.tournament_participants where id in (
  '21000000-0000-4000-8000-000000000201','21000000-0000-4000-8000-000000000202'
)),2,'free-player drift failure preserves both registrations');

delete from public.tournament_participants where id='21000000-0000-4000-8000-000000000202';
select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context));
select results_eq(
  $$select s.key,t.gender_division
    from public.tournaments t join public.sports s on s.id=t.sport_id
    where t.season_year=2026 order by s.key,t.gender_division$$,
  $$values
    ('cricket','male'),
    ('esports_fifa','female'),('esports_fifa','male'),
    ('esports_tekken','female'),('esports_tekken','male'),
    ('football','male'),
    ('padel','female'),('padel','male'),
    ('table_tennis','female'),('table_tennis','male'),
    ('tennis','female'),('tennis','male'),
    ('volleyball','male')$$,
  'helper produces the exact 13-pair catalogue'
);
select is((
  select count(*)::integer
  from private.final_catalogue_retirement_audit a,final_catalogue_context c
  where a.operation_key='final-2026-catalogue'
    and a.approved_hash=c.approved_hash
    and a.participant_snapshot=c.approved_snapshot
),1,'helper stores one exact immutable Cricket retirement audit row');
select is(
  (select array_agg(t.id order by t.id)
   from public.tournaments t,final_catalogue_context c
   where t.id=any(c.surviving_2026_ids)),
  (select surviving_2026_ids from final_catalogue_context),
  'retained 2026 tournaments preserve their source IDs'
);
select is(
  (select array_agg(t.id order by t.id) from public.tournaments t where t.season_year in (2027,2028)),
  (select future_fixture_ids from final_catalogue_context),
  'unrelated 2027 and 2028 tournament fixtures survive unchanged'
);
select is((select count(*) from auth.users),(select auth_user_count from final_catalogue_context),'catalogue transition preserves auth-user count');
select is((select count(*) from public.profiles),(select profile_count from final_catalogue_context),'catalogue transition preserves profile count');
select is((select count(*) from public.user_roles where role='admin'),(select admin_role_count from final_catalogue_context),'catalogue transition preserves admin-role count');

select private.apply_final_tournament_catalogue((select approved_hash from final_catalogue_context));
select is((select count(*)::integer from public.tournaments where season_year=2026),13,'idempotent helper keeps the catalogue at 13 rows');
select is((select count(*)::integer from private.final_catalogue_retirement_audit where operation_key='final-2026-catalogue'),1,'idempotent helper keeps one retirement audit row');

select is((
  select count(*)::integer
  from public.tournaments t
  join public.sports s on s.id=t.sport_id
  left join (values
    ('football','male'),('padel','male'),('padel','female'),
    ('volleyball','male'),('tennis','male'),('tennis','female'),
    ('cricket','male'),('table_tennis','male'),('table_tennis','female'),
    ('esports_fifa','male'),('esports_fifa','female'),
    ('esports_tekken','male'),('esports_tekken','female')
  ) expected(sport_key,division) on expected.sport_key=s.key and expected.division=t.gender_division
  where t.season_year=2026 and expected.sport_key is null
),0,'no unsupported 2026 competition exists');
select is((select count(*)::integer from public.tournaments where season_year=2026),13,'2026 catalogue contains exactly 13 competitions');
select is((select count(*)::integer from public.tournaments where season_year=2026 and gender_division='male'),8,'2026 catalogue contains eight men competitions');
select is((select count(*)::integer from public.tournaments where season_year=2026 and gender_division='female'),5,'2026 catalogue contains five women competitions');
select is(
  (select array_agg(format('%s:%s',registration_policy,policy_count) order by registration_policy)
   from (select registration_policy,count(*)::integer as policy_count from public.tournaments where season_year=2026 group by registration_policy) counts),
  array['individual:6','team_only:6','team_or_free_agent:1']::text[],
  '2026 catalogue owns the exact tournament policy distribution'
);
select is((select count(*)::integer from public.tournaments t join public.sports s on s.id=t.sport_id where t.season_year=2026 and s.key='esports_fifa'),2,'FIFA has two division tournaments');
select is((select count(*)::integer from public.tournaments t join public.sports s on s.id=t.sport_id where t.season_year=2026 and s.key='esports_tekken'),2,'Tekken has two division tournaments');
select is((
  select count(*)::integer
  from public.tournaments t
  join public.sports s on s.id=t.sport_id
  where t.season_year=2026 and s.key='esports_tekken'
    and (t.prizes_ar is not null or t.prizes_en is not null
      or t.prize_pool_ar is not null or t.prize_pool_en is not null
      or t.prize_1st_ar is not null or t.prize_1st_en is not null
      or t.prize_2nd_ar is not null or t.prize_2nd_en is not null
      or t.prize_3rd_ar is not null or t.prize_3rd_en is not null)
),0,'Tekken rows never inherit FIFA prize fields');
select is((
  select count(*)::integer
  from public.tournament_participants p
  join public.tournaments t on t.id=p.tournament_id
  join public.sports s on s.id=t.sport_id
  where p.is_free_agent and p.team_id is null and s.key<>'football'
),0,'no non-Football free players remain');
select is((select count(*)::integer from public.tournaments where season_year=2026 and status='upcoming' and registration_open),13,'all 13 competitions are upcoming with registration open');

select * from finish();
rollback;
