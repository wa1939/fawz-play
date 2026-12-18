\set ON_ERROR_STOP on
-- Guarded pre-reopen recovery only. This intentionally refuses to erase any
-- activity created after the split.
-- After the final catalogue release, repairs require a new reviewed forward
-- migration; this legacy operation must never recreate retired divisions.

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

do $$
declare
  audit_row record;
  mapping record;
  female_team public.tournament_teams%rowtype;
  original_item jsonb;
  closed_version bigint;
begin
  if not exists (
    select 1 from private.release_maintenance_state where singleton and active
  ) then
    raise exception 'gender split rollback: maintenance is not active';
  end if;
  if (select count(*) from private.gender_division_split_audit) <> 7 then
    raise exception 'gender split rollback: complete split audit required';
  end if;
  if exists (
    select 1
    from private.gender_division_split_audit audit
    join public.tournaments source on source.id=audit.source_tournament_id
    join public.tournaments female on female.id=audit.female_tournament_id
    where source.registration_open or female.registration_open
       or source.version<>audit.source_version_after
       or female.version<>audit.female_version_after
  ) then
    raise exception 'gender split rollback: post-split state or version changed';
  end if;
  if exists (
    select 1 from public.tournament_matches m
    join private.gender_division_split_audit a
      on m.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) or exists (
    select 1 from public.tournament_results d
    join private.gender_division_split_audit a
      on d.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) or exists (
    select 1 from public.match_result_history d
    join private.gender_division_split_audit a
      on d.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) or exists (
    select 1 from public.tournament_groups d
    join private.gender_division_split_audit a
      on d.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) or exists (
    select 1 from public.fixture_draws d
    join private.gender_division_split_audit a
      on d.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) or exists (
    select 1 from public.tournament_rankings d
    join private.gender_division_split_audit a
      on d.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) or exists (
    select 1 from public.tournament_awards d
    join private.gender_division_split_audit a
      on d.tournament_id in (a.source_tournament_id,a.female_tournament_id)
  ) then
    raise exception 'gender split rollback: dependent activity exists';
  end if;

  for audit_row in
    select * from private.gender_division_split_audit order by source_tournament_id
  loop
    perform private.lock_tournament(audit_row.source_tournament_id);
    perform private.lock_tournament(audit_row.female_tournament_id);
    perform 1 from public.tournaments
      where id in (audit_row.source_tournament_id,audit_row.female_tournament_id)
      order by id for update;

    for mapping in
      select key::uuid as old_team_id, value::uuid as new_team_id
      from jsonb_each_text(audit_row.female_team_id_mapping)
      order by key
    loop
      select * into female_team
      from public.tournament_teams
      where id=mapping.new_team_id and tournament_id=audit_row.female_tournament_id
      for update;
      if not found then
        raise exception 'gender split rollback: mapped female team is missing';
      end if;

      insert into public.tournament_teams (
        id, tournament_id, name, created_at, captain_user_id, crest_url, pot,
        is_locked, club_code, seed, entry_kind, version
      ) values (
        mapping.old_team_id, audit_row.source_tournament_id,
        female_team.name, female_team.created_at, female_team.captain_user_id,
        female_team.crest_url, female_team.pot, female_team.is_locked,
        female_team.club_code, female_team.seed,
        female_team.entry_kind, female_team.version-1
      );
      update public.tournament_participants
         set tournament_id=audit_row.source_tournament_id, team_id=mapping.old_team_id
       where tournament_id=audit_row.female_tournament_id and team_id=mapping.new_team_id;
      update public.team_invites
         set tournament_id=audit_row.source_tournament_id, team_id=mapping.old_team_id
       where tournament_id=audit_row.female_tournament_id and team_id=mapping.new_team_id;
      delete from public.tournament_teams where id=mapping.new_team_id;
    end loop;

    update public.tournament_participants
       set tournament_id=audit_row.source_tournament_id
     where tournament_id=audit_row.female_tournament_id and team_id is null;

    if exists (select 1 from public.team_invites where tournament_id=audit_row.female_tournament_id)
       or exists (select 1 from public.tournament_teams where tournament_id=audit_row.female_tournament_id)
       or exists (select 1 from public.tournament_participants where tournament_id=audit_row.female_tournament_id) then
      raise exception 'gender split rollback: female tournament still has unmapped rows';
    end if;

    delete from public.tournaments where id=audit_row.female_tournament_id;

    select value into original_item
    from jsonb_array_elements(audit_row.original_tournament_state)
    where (value->>'id')::uuid=audit_row.source_tournament_id;
    closed_version := (original_item->>'version')::bigint
      + case when (original_item->>'registration_open')::boolean then 1 else 0 end;

    update public.tournaments
       set format=(audit_row.source_configuration->>'format')::public.tournament_format,
           team_size=(audit_row.source_configuration->>'team_size')::integer,
           squad_min=(audit_row.source_configuration->>'squad_min')::integer,
           squad_max=(audit_row.source_configuration->>'squad_max')::integer,
           allow_free_agent=(audit_row.source_configuration->>'allow_free_agent')::boolean,
           season_year=(audit_row.source_configuration->>'season_year')::integer,
           gender_division=null,
           registration_policy=null,
           version=closed_version
     where id=audit_row.source_tournament_id;
  end loop;

  delete from private.gender_division_split_audit;
  if (select count(*) from public.tournaments where season_year=2026) <> 7
     or exists (select 1 from public.tournaments where season_year=2026 and gender_division is not null)
     or exists (select 1 from public.tournaments where season_year=2026 and registration_open) then
    raise exception 'gender split rollback: seven-row closed baseline was not restored';
  end if;
end;
$$;

commit;
