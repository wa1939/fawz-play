\set ON_ERROR_STOP on
-- Required psql variable: maintenance_run_id (the ID used at entry).
-- After the final catalogue release, repairs require a new reviewed forward
-- migration; this legacy operation must never restore the old seven-sport state.

begin;

do $$
declare
  final_catalogue_applied boolean := false;
begin
  if to_regclass('private.final_catalogue_retirement_audit') is not null then
    execute $query$
      select exists(
        select 1
        from private.final_catalogue_retirement_audit
        where operation_key='final-2026-catalogue'
      )
    $query$ into final_catalogue_applied;
  end if;
  if final_catalogue_applied then
    raise exception 'final catalogue: legacy gender-split operation is retired';
  end if;
end;
$$;

select set_config('app.gender_split_run_id', :'maintenance_run_id', true);

do $$
declare
  v_run_id uuid := current_setting('app.gender_split_run_id')::uuid;
  grant_row record;
  audit_row record;
  item jsonb;
  target_open boolean;
  target_deadline timestamptz;
begin
  if not exists (
    select 1 from private.release_maintenance_state
    where singleton and active and run_id=v_run_id
  ) then
    raise exception 'maintenance exit: active run does not match';
  end if;
  if (select count(*) from private.gender_division_split_audit) <> 7 then
    raise exception 'maintenance exit: complete seven-row split audit is required';
  end if;

  for audit_row in
    select * from private.gender_division_split_audit order by source_tournament_id
  loop
    select value into item
    from jsonb_array_elements(audit_row.original_tournament_state)
    where (value->>'id')::uuid=audit_row.source_tournament_id;
    if item is null then
      raise exception 'maintenance exit: original state missing source %', audit_row.source_tournament_id;
    end if;
    target_open := (item->>'registration_open')::boolean;
    target_deadline := case when item->'registration_deadline'='null'::jsonb
      then null else (item->>'registration_deadline')::timestamptz end;

    update public.tournaments t
       set registration_open=target_open,
           registration_deadline=target_deadline,
           version=t.version + case
             when t.registration_open is distinct from target_open
               or t.registration_deadline is distinct from target_deadline then 1 else 0 end
     where t.id in (audit_row.source_tournament_id, audit_row.female_tournament_id);

    if (select count(*) from public.tournaments t
        where t.id in (audit_row.source_tournament_id,audit_row.female_tournament_id)
          and t.registration_open=target_open
          and t.registration_deadline is not distinct from target_deadline
          and t.status::text=item->>'status') <> 2 then
      raise exception 'maintenance exit: tournament state restore failed for %', audit_row.sport_key;
    end if;
  end loop;

  for grant_row in
    select * from private.release_acl_snapshot
    where run_id=v_run_id
    order by object_kind, object_identity, grantee, privilege_type
  loop
    if grant_row.object_kind in ('table','storage') then
      execute format(
        'grant %s on table %s to %s%s',
        grant_row.privilege_type,
        grant_row.object_identity,
        case when grant_row.grantee='PUBLIC' then 'PUBLIC' else quote_ident(grant_row.grantee) end,
        case when grant_row.is_grantable then ' with grant option' else '' end
      );
    elsif grant_row.object_kind='routine' then
      execute format(
        'grant %s on function %s to %s%s',
        grant_row.privilege_type,
        grant_row.object_identity,
        case when grant_row.grantee='PUBLIC' then 'PUBLIC' else quote_ident(grant_row.grantee) end,
        case when grant_row.is_grantable then ' with grant option' else '' end
      );
    end if;
  end loop;

  if to_regclass('cron.job') is not null then
    if exists (
      select 1
      from private.release_job_snapshot snapshot
      join cron.job job on job.jobid=snapshot.jobid
      where snapshot.run_id=v_run_id
        and job.active is distinct from snapshot.active
    ) then
      if not has_table_privilege(current_user, 'cron.job', 'UPDATE') then
        raise exception 'maintenance exit: cron state changed but cannot be restored by %', current_user;
      end if;
      update cron.job job
         set active=snapshot.active
        from private.release_job_snapshot snapshot
       where snapshot.run_id=v_run_id and snapshot.jobid=job.jobid
         and job.active is distinct from snapshot.active;
    end if;
    if exists (
      select 1 from private.release_job_snapshot snapshot
      left join cron.job job on job.jobid=snapshot.jobid
      where snapshot.run_id=v_run_id
        and (job.jobid is null or job.active is distinct from snapshot.active)
    ) then
      raise exception 'maintenance exit: cron state restoration failed';
    end if;
  end if;

  update private.release_maintenance_state
     set active=false, run_id=null, operation=null, entered_at=null,
         entered_by=null, source_configuration_hash=null,
         original_tournament_state=null
   where singleton and run_id=v_run_id;
  if not found then
    raise exception 'maintenance exit: failed to clear active flag';
  end if;
end;
$$;

commit;
