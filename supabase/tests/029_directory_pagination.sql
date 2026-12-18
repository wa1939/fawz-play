begin;
select plan(37);

select has_function(
  'public',
  'admin_list_roster_page',
  array['text','text','text','integer','smallint','text','uuid'],
  'bounded admin directory page RPC exists'
);
select has_function(
  'public',
  'peer_list_directory_page',
  array['text','integer','text','uuid'],
  'peer-safe directory page RPC exists'
);
select has_function(
  'public',
  'admin_import_athlete_batch',
  array['uuid','jsonb'],
  'trusted transactional athlete import RPC exists'
);
select has_function(
  'public',
  'bootstrap_first_admin',
  array['uuid'],
  'identity-free first-admin bootstrap RPC exists'
);

select ok(
  not has_function_privilege('anon',to_regprocedure('public.admin_list_roster_page(text,text,text,integer,smallint,text,uuid)'),'execute')
  and has_function_privilege('authenticated',to_regprocedure('public.admin_list_roster_page(text,text,text,integer,smallint,text,uuid)'),'execute'),
  'admin page RPC is unavailable anonymously and callable only after its internal admin check'
);
select ok(
  not has_function_privilege('anon',to_regprocedure('public.peer_list_directory_page(text,integer,text,uuid)'),'execute')
  and has_function_privilege('authenticated',to_regprocedure('public.peer_list_directory_page(text,integer,text,uuid)'),'execute'),
  'peer page RPC is authenticated-only'
);
select ok(
  not has_function_privilege('anon',to_regprocedure('public.admin_import_athlete_batch(uuid,jsonb)'),'execute')
  and not has_function_privilege('authenticated',to_regprocedure('public.admin_import_athlete_batch(uuid,jsonb)'),'execute')
  and has_function_privilege('service_role',to_regprocedure('public.admin_import_athlete_batch(uuid,jsonb)'),'execute'),
  'athlete import is service-boundary only'
);
select ok(
  not has_function_privilege('anon',to_regprocedure('public.bootstrap_first_admin(uuid)'),'execute')
  and not has_function_privilege('authenticated',to_regprocedure('public.bootstrap_first_admin(uuid)'),'execute')
  and has_function_privilege('service_role',to_regprocedure('public.bootstrap_first_admin(uuid)'),'execute'),
  'first-admin bootstrap is service-boundary only'
);
select ok(
  not has_table_privilege('authenticated','public.invited_guests','select')
  and not has_column_privilege('authenticated','public.invited_guests','email','select')
  and not has_column_privilege('authenticated','public.invited_guests','athlete_number','select')
  and not has_column_privilege('authenticated','public.invited_guests','phone','select')
  and not has_table_privilege('authenticated','public.roster_directory','select'),
  'authenticated clients have no direct raw roster or athlete-number view read path'
);
select ok(
  not exists(
    select 1
    from pg_policies policy
    where policy.schemaname='public'
      and policy.tablename='invited_guests'
      and policy.cmd='SELECT'
      and 'authenticated'=any(policy.roles)
      and regexp_replace(coalesce(policy.qual,''),'[()]','','g')='true'
  ),
  'no broad authenticated USING true roster policy remains'
);
select ok(
  (
    select procedure.prosecdef
      and lower(coalesce(array_to_string(procedure.proconfig,','),'')) like '%search_path=%'
    from pg_proc procedure
    where procedure.oid=to_regprocedure('public.admin_list_roster_page(text,text,text,integer,smallint,text,uuid)')
  ),
  'admin page RPC is a hardened security definer'
);
select ok(
  (
    select procedure.prosecdef
      and lower(coalesce(array_to_string(procedure.proconfig,','),'')) like '%search_path=%'
    from pg_proc procedure
    where procedure.oid=to_regprocedure('public.peer_list_directory_page(text,integer,text,uuid)')
  ),
  'peer page RPC is a hardened security definer'
);

select is(
  (
    select string_agg(parameter_name,',' order by ordinal_position)
    from information_schema.parameters
    where specific_schema='public'
      and specific_name like 'peer_list_directory_page_%'
      and parameter_mode='OUT'
  ),
  'directory_id,activated_user_id,full_name_ar,full_name_en,avatar_url,pending,cursor_sort_key',
  'peer output contains only the approved public-safe fields'
);

create temporary table directory_actors as
select
  tests.create_user('directory-admin@example.test','male') as admin_id,
  tests.create_user('directory-peer@example.test','female') as peer_id;

select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
select ok(
  (select public.bootstrap_first_admin(admin_id) from directory_actors),
  'service bootstrap grants the first admin without embedding an identity in source'
);
select ok(
  not (select public.bootstrap_first_admin(peer_id) from directory_actors),
  'bootstrap preserves the existing admin role and refuses a second first-admin mutation'
);

create temporary table profile_only_actor as
select tests.create_user('profile-only-account@example.test','female') as profile_id;
grant select on profile_only_actor to authenticated;
delete from public.invited_guests
where email='profile-only-account@example.test';
update public.profiles
set activated_at=clock_timestamp(),full_name_en='Profile Only Account'
where email='profile-only-account@example.test';

insert into public.invited_guests(
  id,email,full_name_en,full_name_ar,gender,athlete_number
)
select
  ('31000000-0000-4000-8000-'||lpad(series::text,12,'0'))::uuid,
  'directory-person-'||series||'@example.test',
  case when series in (1,2) then 'Plan017 Fixture Duplicate Display' else 'Plan017 Fixture Person '||lpad(series::text,4,'0') end,
  'اختبار '||series,
  case when series%2=0 then 'female' else 'male' end,
  'SYN-'||lpad(series::text,4,'0')
from generate_series(1,3075) series
on conflict(email) do nothing;

create temporary table traversed_admin_directory(directory_id uuid);
create or replace function pg_temp.capture_admin_directory()
returns integer
language plpgsql
as $$
declare
  v_ids uuid[];
  v_ranks smallint[];
  v_sorts text[];
  v_count integer;
  v_after_id uuid;
  v_after_rank smallint;
  v_after_sort text;
  v_iterations integer:=0;
begin
  truncate table pg_temp.traversed_admin_directory;
  loop
    select
      array_agg(page.id order by page.cursor_activation_rank,page.cursor_sort_key,page.id),
      array_agg(page.cursor_activation_rank order by page.cursor_activation_rank,page.cursor_sort_key,page.id),
      array_agg(page.cursor_sort_key order by page.cursor_activation_rank,page.cursor_sort_key,page.id)
    into v_ids,v_ranks,v_sorts
    from (
      select *
      from public.admin_list_roster_page(
        'Plan017 Fixture', 'all','all',100,v_after_rank,v_after_sort,v_after_id
      )
      order by cursor_activation_rank,cursor_sort_key,id
      limit 100
    ) page;

    v_count:=coalesce(cardinality(v_ids),0);
    exit when v_count=0;
    insert into pg_temp.traversed_admin_directory(directory_id)
    select unnest(v_ids);
    v_after_id:=v_ids[v_count];
    v_after_rank:=v_ranks[v_count];
    v_after_sort:=v_sorts[v_count];
    v_iterations:=v_iterations+1;
    if v_iterations>40 then
      raise exception 'DIRECTORY_TRAVERSAL_DID_NOT_TERMINATE';
    end if;
    exit when v_count<100;
  end loop;
  return (select count(*)::integer from pg_temp.traversed_admin_directory);
end
$$;

select tests.authenticate_as(peer_id) from directory_actors;
select is(
  (select count(*)::integer from public.peer_list_directory_page('',60,null,null)),
  61,
  'peer RPC returns one lookahead row for a bounded 60-row page'
);
select is(
  (select count(*)::integer from public.peer_list_directory_page('',500,null,null)),
  101,
  'peer RPC clamps oversized requests to 100 plus one lookahead row'
);
select is(
  (
    with first_page as (
      select * from public.peer_list_directory_page('',10,null,null) limit 10
    ), cursor_row as (
      select * from first_page order by cursor_sort_key desc,directory_id desc limit 1
    ), second_page as (
      select page.*
      from cursor_row cursor_value
      cross join lateral public.peer_list_directory_page(
        '',10,cursor_value.cursor_sort_key,cursor_value.directory_id
      ) page
      limit 10
    )
    select count(*)::integer
    from first_page join second_page using(directory_id)
  ),
  0,
  'peer cursor pages do not overlap even when display names duplicate'
);
select ok(
  exists(select 1 from public.peer_list_directory_page('Duplicate Display',60,null,null) having count(*)=2),
  'peer search preserves distinct duplicate display names'
);
reset role;

select tests.authenticate_as(admin_id) from directory_actors;
reset role;
select is(
  pg_temp.capture_admin_directory(),
  3075,
  'admin cursor traverses all 3,055-plus synthetic roster rows'
);
select is(
  (select count(distinct directory_id)::integer from pg_temp.traversed_admin_directory),
  3075,
  'admin cursor traversal has no duplicate stable IDs'
);

select tests.authenticate_as(admin_id) from directory_actors;
select is(
  (select count(*)::integer from public.admin_list_roster_page('', 'all','all',60,null,null,null)),
  61,
  'admin RPC returns one lookahead row for a bounded page'
);
select ok(
  (select bool_and(gender='female') from public.admin_list_roster_page('', 'all','female',60,null,null,null)),
  'admin gender filter is enforced on the server'
);
select ok(
  (select bool_and(activated_at is null) from public.admin_list_roster_page('', 'pending','all',60,null,null,null)),
  'admin activation filter is enforced on the server'
);
select ok(
  (select count(*)=2 from public.admin_list_roster_page('Duplicate Display','all','all',60,null,null,null)),
  'admin search preserves duplicate identities'
);
select ok(
  (select count(*)=1
   from public.admin_list_roster_page('Profile Only Account','all','all',60,null,null,null))
  and
  (select id
   from public.admin_list_roster_page('Profile Only Account','all','all',60,null,null,null)
   order by id
   limit 1)=(select profile_id from profile_only_actor),
  'admin full-outer roster includes a profile-only account with a stable profile ID'
);
reset role;

create temporary table import_actor as
select tests.create_user('import-sync@example.test','male') as user_id;
update public.invited_guests
set email='Import-Sync@Example.test'
where lower(email)='import-sync@example.test';
update public.profiles
set
  activated_at=clock_timestamp(),
  full_name_en='Before Import',
  full_name_ar='قبل',
  athlete_number=null,
  phone=null
where id=(select user_id from import_actor);

create temporary table athlete_import_payloads as
select
  jsonb_build_array(
    jsonb_build_object(
      'email','import-sync@example.test','full_name_en','Imported Name',
      'full_name_ar','اسم مستورد','gender','female',
      'athlete_number','IMP-0001','phone','0500000001'
    ),
    jsonb_build_object(
      'email','import-second@example.test','full_name_en','Second Imported',
      'full_name_ar','مستورد ثان','gender','male',
      'athlete_number','IMP-0002','phone',null
    )
  ) as initial_payload,
  jsonb_build_array(
    jsonb_build_object(
      'email',' IMPORT-SECOND@EXAMPLE.TEST ','full_name_en',' Second Imported ',
      'full_name_ar',' مستورد ثان ','gender','male',
      'athlete_number',' IMP-0002 ','phone',''
    ),
    jsonb_build_object(
      'email',' IMPORT-SYNC@EXAMPLE.TEST ','full_name_en',' Imported Name ',
      'full_name_ar',' اسم مستورد ','gender','female',
      'athlete_number',' IMP-0001 ','phone',' 0500000001 '
    )
  ) as replay_payload,
  jsonb_build_array(
    jsonb_build_object(
      'email','import-sync@example.test','full_name_en','Changed Replay',
      'full_name_ar','اسم مستورد','gender','female',
      'athlete_number','IMP-0001','phone','0500000001'
    )
  ) as mismatch_payload;

select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
select ok(
  (
    select applied_count=2 and replayed=false
    from public.admin_import_athlete_batch(
      '33000000-0000-4000-8000-000000000001'::uuid,
      (select initial_payload from athlete_import_payloads)
    )
  ),
  'athlete import applies a new canonical batch'
);
select ok(
  (
    select applied_count=2 and replayed=true
    from public.admin_import_athlete_batch(
      '33000000-0000-4000-8000-000000000001'::uuid,
      (select replay_payload from athlete_import_payloads)
    )
  ),
  'same semantic payload replays after row order, case, and whitespace normalization'
);
select throws_ok(
  $$select * from public.admin_import_athlete_batch(
    '33000000-0000-4000-8000-000000000001'::uuid,
    (select mismatch_payload from athlete_import_payloads)
  )$$,
  '22023',
  'IMPORT_BATCH_REPLAY_MISMATCH',
  'same batch ID rejects a different canonical payload'
);
select ok(
  (
    select count(*)=1
      and min(email)='import-sync@example.test'
      and min(athlete_number)='IMP-0001'
    from public.invited_guests
    where lower(btrim(email))='import-sync@example.test'
  ),
  'normalized-email conflict updates one canonical roster row'
);
select ok(
  (
    select full_name_en='Imported Name'
      and full_name_ar='اسم مستورد'
      and gender='female'
      and athlete_number='IMP-0001'
      and phone='0500000001'
    from public.profiles
    where id=(select user_id from import_actor)
  ),
  'import synchronizes allowed authoritative fields onto an activated matching profile'
);
select ok(
  (
    select payload_digest ~ '^[0-9a-f]{64}$'
    from public.athlete_import_batches
    where id='33000000-0000-4000-8000-000000000001'::uuid
  ),
  'applied import batch stores a canonical SHA-256 digest'
);

insert into public.tournaments(
  id,sport_id,name_en,format,team_size,squad_min,squad_max,allow_free_agent,
  max_teams,status,rules_code,season_year,gender_division,registration_policy
)
values(
  '33000000-0000-4000-8000-000000000010'::uuid,
  (select id from public.sports where key='table_tennis'),
  'Import history guard',
  'solo'::public.tournament_format,1,1,1,false,64,
  'upcoming'::public.tournament_status,'generic_knockout',2099,'female','individual'
);
insert into public.tournament_participants(tournament_id,user_id,is_free_agent)
select
  '33000000-0000-4000-8000-000000000010'::uuid,
  user_id,
  false
from import_actor;

select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
select throws_ok(
  $$select * from public.admin_import_athlete_batch(
    '33000000-0000-4000-8000-000000000011'::uuid,
    jsonb_build_array(jsonb_build_object(
      'email','import-sync@example.test',
      'full_name_en','Imported Name',
      'full_name_ar','اسم مستورد',
      'gender','male',
      'athlete_number','IMP-0001',
      'phone','0500000001'
    ))
  )$$,
  '23514',
  'FAWZ_GENDER_CHANGE_CONFLICT: competition history exists',
  'athlete import cannot change the division of a participant with competition history'
);
select ok(
  (select gender='female' from public.profiles where id=(select user_id from import_actor))
  and
  (select gender='female' from public.invited_guests where lower(btrim(email))='import-sync@example.test'),
  'rejected gender import leaves the activated profile and roster synchronized'
);

select tests.authenticate_as(peer_id) from directory_actors;
select throws_ok(
  $$select * from public.admin_list_roster_page('', 'all','all',60,null,null,null)$$,
  '42501',
  'ADMIN_ONLY',
  'non-admin callers cannot read sensitive roster pages'
);
reset role;

select tests.authenticate_anon();
select throws_ok(
  $$select * from public.peer_list_directory_page('',60,null,null)$$,
  '42501',
  'permission denied for function peer_list_directory_page',
  'anonymous callers cannot execute the peer directory'
);
reset role;

select ok(
  exists(select 1 from pg_indexes where schemaname='public' and indexname='invited_guests_directory_order_idx')
  and exists(select 1 from pg_indexes where schemaname='public' and indexname='profiles_normalized_email_idx'),
  'directory cursor and normalized join indexes are installed'
);

select * from finish();
rollback;
