\set ON_ERROR_STOP on
-- Required psql variables:
--   maintenance_run_id : fresh UUID
--   source_hash        : reviewed canonical source configuration hash
--   original_state     : reviewed 7-row JSON array captured immediately before entry

begin;

select set_config('app.gender_split_run_id', :'maintenance_run_id', true);
select set_config('app.gender_split_source_hash', :'source_hash', true);
select set_config('app.gender_split_original_state', :'original_state', true);

do $$
declare
  v_run_id uuid := current_setting('app.gender_split_run_id')::uuid;
  source_hash text := current_setting('app.gender_split_source_hash');
  original_state jsonb := current_setting('app.gender_split_original_state')::jsonb;
  target record;
  role_name text;
begin
  if source_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'maintenance: invalid source hash';
  end if;
  if exists (select 1 from private.release_maintenance_state where singleton and active) then
    raise exception 'maintenance: another release operation is active';
  end if;
  if exists (select 1 from private.release_acl_snapshot where release_acl_snapshot.run_id=v_run_id)
     or exists (select 1 from private.release_job_snapshot where release_job_snapshot.run_id=v_run_id) then
    raise exception 'maintenance: run ID has already been used';
  end if;

  insert into private.release_acl_snapshot(
    run_id, object_kind, object_identity, grantee, privilege_type, is_grantable
  )
  select v_run_id,
         case when table_schema='storage' then 'storage' else 'table' end,
         quote_ident(table_schema)||'.'||quote_ident(table_name),
         grantee, privilege_type, is_grantable='YES'
  from information_schema.table_privileges
  where table_schema in ('public','storage')
    and grantee in ('PUBLIC','anon','authenticated','service_role')
    and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE');

  insert into private.release_acl_snapshot(
    run_id, object_kind, object_identity, grantee, privilege_type, is_grantable
  )
  select v_run_id, 'routine', p.oid::regprocedure::text,
         case when expanded.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(expanded.grantee) end,
         expanded.privilege_type, expanded.is_grantable
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  cross join lateral pg_catalog.aclexplode(
    coalesce(p.proacl, pg_catalog.acldefault('f',p.proowner))
  ) expanded
  where n.nspname='public'
    and p.provolatile='v'
    and expanded.privilege_type='EXECUTE'
    and (case when expanded.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(expanded.grantee) end)
      in ('PUBLIC','anon','authenticated','service_role');

  if to_regclass('cron.job') is not null then
    insert into private.release_job_snapshot(run_id, jobid, jobname, active)
    select v_run_id, jobid, jobname, active from cron.job;
  end if;

  update private.release_maintenance_state
     set active=true,
         run_id=v_run_id,
         operation='gender_division_split_2026',
         entered_at=now(),
         entered_by=current_user,
         source_configuration_hash=source_hash,
         original_tournament_state=original_state
   where singleton;

  perform private.close_2026_source_registrations(original_state);

  for target in
    select n.nspname as schema_name, c.relname as object_name
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where c.relkind in ('r','p','v','m','f')
      and (n.nspname='public' or (n.nspname='storage' and c.relname='objects'))
  loop
    foreach role_name in array array['PUBLIC','anon','authenticated','service_role'] loop
      execute format(
        'revoke insert, update, delete, truncate on table %I.%I from %s',
        target.schema_name, target.object_name,
        case when role_name='PUBLIC' then 'PUBLIC' else quote_ident(role_name) end
      );
    end loop;
  end loop;

  for target in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.provolatile='v'
  loop
    foreach role_name in array array['PUBLIC','anon','authenticated','service_role'] loop
      execute format(
        'revoke execute on function %s from %s', target.signature,
        case when role_name='PUBLIC' then 'PUBLIC' else quote_ident(role_name) end
      );
    end loop;
  end loop;

  -- The trusted Edge Function probe remains the sole service-role exception.
  grant execute on function public.get_release_maintenance_state() to service_role;

  if to_regclass('cron.job') is not null
     and exists (select 1 from cron.job where active) then
    if not has_table_privilege(current_user, 'cron.job', 'UPDATE') then
      raise exception 'maintenance: active cron jobs exist but cannot be paused by %', current_user;
    end if;
    update cron.job set active=false where active;
  end if;
end;
$$;

commit;
