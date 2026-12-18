-- Stage A: backward-compatible preparation for gender-separated tournaments.
-- This migration intentionally leaves tournament classification and athlete
-- gender nullable. Final NOT NULL and roster enforcement arrive in Stage B,
-- after the reviewed production split has completed.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Authoritative sport registration matrix
-- ---------------------------------------------------------------------------

create table if not exists private.sport_registration_rules (
  sport_id uuid primary key references public.sports(id) on delete restrict,
  sport_key text not null unique,
  registration_policy text not null check (
    registration_policy in ('team_only', 'team_or_free_agent', 'individual')
  ),
  tournament_format public.tournament_format not null,
  team_size integer not null check (team_size > 0),
  squad_min integer not null check (squad_min > 0),
  squad_max integer not null check (squad_max >= squad_min),
  requires_sport_profile boolean not null,
  requires_position boolean not null,
  check ((requires_position = false) or requires_sport_profile)
);
revoke all on private.sport_registration_rules from public, anon, authenticated, service_role;

insert into private.sport_registration_rules (
  sport_id, sport_key, registration_policy, tournament_format,
  team_size, squad_min, squad_max, requires_sport_profile, requires_position
)
select s.id, rule.sport_key, rule.registration_policy,
       rule.tournament_format::public.tournament_format,
       rule.team_size, rule.squad_min, rule.squad_max,
       rule.requires_sport_profile, rule.requires_position
from (values
  ('football',      'team_only',          'team', 11, 12, 16, true,  true),
  ('padel',         'team_or_free_agent', 'team',  2,  2,  2, false, false),
  ('volleyball',    'team_or_free_agent', 'team',  6,  6,  6, false, false),
  ('tennis',        'team_or_free_agent', 'team',  2,  2,  2, false, false),
  ('cricket',       'team_or_free_agent', 'team', 11, 11, 11, false, false),
  ('table_tennis',  'individual',         'solo',  1,  1,  1, false, false),
  ('esports_fifa',  'individual',         'solo',  1,  1,  1, false, false)
) as rule(
  sport_key, registration_policy, tournament_format,
  team_size, squad_min, squad_max, requires_sport_profile, requires_position
)
join public.sports s on s.key = rule.sport_key
on conflict (sport_id) do update set
  sport_key = excluded.sport_key,
  registration_policy = excluded.registration_policy,
  tournament_format = excluded.tournament_format,
  team_size = excluded.team_size,
  squad_min = excluded.squad_min,
  squad_max = excluded.squad_max,
  requires_sport_profile = excluded.requires_sport_profile,
  requires_position = excluded.requires_position;

do $$
declare rule_count integer;
begin
  select count(*) into rule_count from private.sport_registration_rules;
  if rule_count <> 7 then
    raise exception 'gender division preparation requires exactly 7 retained sport rules, found %', rule_count;
  end if;
  if exists (select 1 from private.sport_registration_rules where sport_key = 'bowling') then
    raise exception 'Bowling must not have a registration rule in the 2026 release';
  end if;
end;
$$;

alter table public.tournaments
  add column if not exists gender_division text,
  add column if not exists registration_policy text;

-- The approved source release contains either no tournaments (a pristine
-- environment) or exactly one unclassified tournament for each retained
-- sport. Classify that reviewed source set as the 2026 season before the
-- owner-only split helper is installed. Fail closed for every other shape.
do $$
declare
  tournament_count integer;
begin
  select count(*) into tournament_count from public.tournaments;
  if tournament_count not in (0, 7) then
    raise exception 'gender preparation: expected zero or seven source tournaments';
  end if;

  if tournament_count = 7 and (
    exists (
      select 1
      from public.tournaments t
      left join private.sport_registration_rules r on r.sport_id=t.sport_id
      where r.sport_id is null
         or t.gender_division is not null
         or t.registration_policy is not null
         or t.season_year is not null
    )
    or exists (
      select t.sport_id
      from public.tournaments t
      group by t.sport_id
      having count(*) <> 1
    )
    or (select count(distinct t.sport_id) from public.tournaments t) <> 7
  ) then
    raise exception 'gender preparation: source tournament set is not the approved unclassified shape';
  end if;

  if tournament_count = 7 then
    update public.tournaments set season_year=2026;
  end if;
end;
$$;

alter table public.tournaments drop constraint if exists tournaments_gender_division_check;
alter table public.tournaments add constraint tournaments_gender_division_check
  check (gender_division is null or gender_division in ('male', 'female')) not valid;
alter table public.tournaments validate constraint tournaments_gender_division_check;

alter table public.tournaments drop constraint if exists tournaments_registration_policy_check;
alter table public.tournaments add constraint tournaments_registration_policy_check
  check (registration_policy is null or registration_policy in (
    'team_only', 'team_or_free_agent', 'individual'
  )) not valid;
alter table public.tournaments validate constraint tournaments_registration_policy_check;

alter table public.tournaments drop constraint if exists tournaments_season_year_check;
alter table public.tournaments add constraint tournaments_season_year_check
  check (season_year is null or season_year between 2026 and 2100) not valid;
alter table public.tournaments validate constraint tournaments_season_year_check;

-- ---------------------------------------------------------------------------
-- Gender source hardening while columns remain nullable
-- ---------------------------------------------------------------------------

alter table public.profiles drop constraint if exists profiles_gender_check;
alter table public.profiles add constraint profiles_gender_check
  check (gender is null or gender in ('male', 'female')) not valid;
alter table public.profiles validate constraint profiles_gender_check;

alter table public.invited_guests drop constraint if exists invited_guests_gender_check;
alter table public.invited_guests add constraint invited_guests_gender_check
  check (gender is null or gender in ('male', 'female')) not valid;
alter table public.invited_guests validate constraint invited_guests_gender_check;

-- PostgreSQL table-level UPDATE includes newly added columns. Remove it before
-- granting only fields that athlete screens currently edit.
revoke insert, update on public.profiles from public, anon, authenticated;
revoke select on public.profiles from public, anon, authenticated;
grant select (
  id, kunya, full_name_ar, full_name_en, avatar_url,
  invited_at, activated_at, project_start_date, created_at, updated_at
) on public.profiles to authenticated;
grant update (full_name_ar, full_name_en, avatar_url, activated_at)
  on public.profiles to authenticated;

revoke select, insert, update, delete on public.invited_guests
  from public, anon, authenticated;
grant select (full_name_ar, full_name_en, athlete_number)
  on public.invited_guests to authenticated;

create or replace function private.reject_non_admin_gender_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.gender is distinct from old.gender
     and auth.uid() is not null
     and not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'FAWZ_FORBIDDEN: athlete gender is admin-controlled'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_non_admin_gender_change() from public, anon, authenticated, service_role;

drop trigger if exists profiles_reject_non_admin_gender_change on public.profiles;
create trigger profiles_reject_non_admin_gender_change
before update of gender on public.profiles
for each row execute function private.reject_non_admin_gender_change();

drop trigger if exists invited_guests_reject_non_admin_gender_change on public.invited_guests;
create trigger invited_guests_reject_non_admin_gender_change
before update of gender on public.invited_guests
for each row execute function private.reject_non_admin_gender_change();

create table if not exists private.admin_security_audit (
  id bigint generated always as identity primary key,
  event_code text not null,
  actor_id uuid,
  subject_id uuid,
  occurred_at timestamptz not null default now()
);
revoke all on private.admin_security_audit from public, anon, authenticated, service_role;

create or replace function public.admin_set_person_gender(
  p_profile_id uuid,
  p_gender text,
  p_expected_updated_at timestamptz
)
returns table(id uuid, gender text, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  target public.profiles%rowtype;
  roster_email text;
begin
  actor_id := private.require_admin();
  if p_gender not in ('male', 'female') then
    raise exception 'FAWZ_GENDER_REQUIRED: gender must be male or female' using errcode = '22023';
  end if;

  select * into target from public.profiles where profiles.id = p_profile_id for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND: profile not found' using errcode = 'P0002';
  end if;
  if target.updated_at is distinct from p_expected_updated_at then
    raise exception 'FAWZ_STALE_VERSION: profile changed' using errcode = '40001';
  end if;
  if exists (select 1 from public.tournament_participants p where p.user_id = p_profile_id)
     or exists (select 1 from public.tournament_teams t where t.captain_user_id = p_profile_id)
     or exists (select 1 from public.team_invites i where i.player_id = p_profile_id and i.status = 'pending') then
    raise exception 'FAWZ_GENDER_CHANGE_CONFLICT: competition history exists' using errcode = '23514';
  end if;

  select ig.email into roster_email
  from public.invited_guests ig
  where lower(ig.email) = lower(target.email)
  for update;
  if roster_email is null then
    raise exception 'FAWZ_NOT_FOUND: authoritative roster row not found' using errcode = 'P0002';
  end if;

  update public.invited_guests set gender = p_gender where email = roster_email;
  update public.profiles p
     set gender = p_gender, updated_at = now()
   where p.id = p_profile_id
   returning p.id, p.gender, p.updated_at into id, gender, updated_at;

  insert into private.admin_security_audit(event_code, actor_id, subject_id)
  values ('person_gender_changed', actor_id, p_profile_id);
  return next;
end;
$$;
revoke all on function public.admin_set_person_gender(uuid, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_person_gender(uuid, text, timestamptz)
  to authenticated;

drop view if exists public.roster_directory;
create view public.roster_directory
with (security_invoker = on) as
select full_name_ar, full_name_en, athlete_number
from public.invited_guests
where athlete_number is not null;
revoke all on public.roster_directory from public, anon;
grant select on public.roster_directory to authenticated;

-- ---------------------------------------------------------------------------
-- Release maintenance foundation
-- ---------------------------------------------------------------------------

create table if not exists private.release_maintenance_state (
  singleton boolean primary key default true check (singleton),
  active boolean not null default false,
  run_id uuid,
  operation text,
  entered_at timestamptz,
  entered_by text,
  source_configuration_hash text,
  original_tournament_state jsonb,
  check ((active and run_id is not null and entered_at is not null)
      or (not active and run_id is null and entered_at is null))
);
insert into private.release_maintenance_state(singleton, active)
values (true, false)
on conflict (singleton) do nothing;

create table if not exists private.release_acl_snapshot (
  run_id uuid not null,
  object_kind text not null check (object_kind in ('table', 'routine', 'storage')),
  object_identity text not null,
  grantee text not null,
  privilege_type text not null,
  is_grantable boolean not null,
  primary key (run_id, object_kind, object_identity, grantee, privilege_type)
);

create table if not exists private.release_job_snapshot (
  run_id uuid not null,
  jobid bigint not null,
  jobname text,
  active boolean not null,
  primary key (run_id, jobid)
);

revoke all on private.release_maintenance_state from public, anon, authenticated, service_role;
revoke all on private.release_acl_snapshot from public, anon, authenticated, service_role;
revoke all on private.release_job_snapshot from public, anon, authenticated, service_role;

create or replace function public.get_release_maintenance_state()
returns table(active boolean, code text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.active,
         case when s.active then 'FAWZ_RELEASE_MAINTENANCE' else null end
  from private.release_maintenance_state s
  where s.singleton;
$$;
revoke all on function public.get_release_maintenance_state()
  from public, anon, authenticated, service_role;
grant execute on function public.get_release_maintenance_state() to service_role;

create or replace function private.close_2026_source_registrations(
  expected_original_state jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare item jsonb;
begin
  if jsonb_typeof(expected_original_state) <> 'array'
     or jsonb_array_length(expected_original_state) <> 7 then
    raise exception 'maintenance: expected seven source-state rows';
  end if;
  for item in
    select value from jsonb_array_elements(expected_original_state)
    order by value->>'id'
  loop
    perform private.lock_tournament((item->>'id')::uuid);
    if not exists (
      select 1
      from public.tournaments t
      join private.sport_registration_rules r on r.sport_id=t.sport_id
      where t.id=(item->>'id')::uuid
        and t.season_year=2026
        and t.gender_division is null
        and t.registration_policy is null
        and t.registration_open=(item->>'registration_open')::boolean
        and t.registration_deadline is not distinct from
          case when item->'registration_deadline'='null'::jsonb
               then null else (item->>'registration_deadline')::timestamptz end
        and t.status::text=item->>'status'
        and t.version=(item->>'version')::bigint
      for update
    ) then
      raise exception 'maintenance: source state drift for %', item->>'id';
    end if;
    update public.tournaments
       set registration_open=false, version=version+1
     where id=(item->>'id')::uuid and registration_open;
  end loop;
end;
$$;
revoke all on function private.close_2026_source_registrations(jsonb)
  from public, anon, authenticated, service_role;

comment on table private.sport_registration_rules is
  'Database-owned registration and exact roster policy for retained sports.';
comment on table private.release_maintenance_state is
  'Owner-controlled global write freeze state used during staged data operations.';
comment on function public.get_release_maintenance_state() is
  'Minimal service-role-only maintenance probe for trusted Edge Functions.';
