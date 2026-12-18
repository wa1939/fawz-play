-- Secure, match-scoped attendance. QR secrets and tokens never enter PostgreSQL.

do $$
begin
  if exists (select 1 from public.match_attendance where user_id is null or scanned_by is null) then
    raise exception 'FAWZ_ATTENDANCE_LEGACY_NULLS';
  end if;
end $$;

alter table public.match_attendance alter column user_id set not null;
alter table public.match_attendance alter column scanned_by set not null;
alter table public.match_attendance drop constraint if exists match_attendance_user_id_fkey;
alter table public.match_attendance drop constraint if exists match_attendance_scanned_by_fkey;
alter table public.match_attendance
  add constraint match_attendance_user_id_fkey foreign key (user_id) references auth.users(id) on delete restrict,
  add constraint match_attendance_scanned_by_fkey foreign key (scanned_by) references auth.users(id) on delete restrict;
alter table public.match_attendance drop constraint if exists match_attendance_match_id_team_id_user_id_key;
create unique index if not exists match_attendance_match_user_key on public.match_attendance(match_id,user_id);

create table if not exists public.match_attendance_counters (
  match_id uuid not null references public.tournament_matches(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.tournament_teams(id) on delete cascade,
  count integer not null default 0 check (count >= 0),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  primary key (match_id,team_id)
);

insert into public.match_attendance_counters(match_id,tournament_id,team_id,count)
select a.match_id,m.tournament_id,a.team_id,count(*)::integer
from public.match_attendance a join public.tournament_matches m on m.id=a.match_id
group by a.match_id,m.tournament_id,a.team_id
on conflict (match_id,team_id) do update set
  count=excluded.count, version=public.match_attendance_counters.version+1, updated_at=now();

alter table public.match_attendance_counters enable row level security;
drop policy if exists "attendance counters visible" on public.match_attendance_counters;
create policy "attendance counters visible" on public.match_attendance_counters
for select to authenticated using (
  exists(select 1 from public.tournament_matches m where m.id=match_id)
);
revoke all on public.match_attendance_counters from public,anon,authenticated;
grant select on public.match_attendance_counters to authenticated;
grant all on public.match_attendance_counters to service_role;

drop policy if exists "attendance readable" on public.match_attendance;
drop policy if exists "attendance admin write" on public.match_attendance;
drop policy if exists "captain can insert own team attendance" on public.match_attendance;
drop policy if exists "secure attendance read" on public.match_attendance;
create policy "secure attendance read" on public.match_attendance
for select to authenticated using (
  user_id=auth.uid()
  or public.has_role(auth.uid(),'admin')
  or exists(select 1 from public.tournament_teams t where t.id=team_id and t.captain_user_id=auth.uid())
);
revoke insert,update,delete on public.match_attendance from authenticated,anon,public;
grant select on public.match_attendance to authenticated;

create or replace function public.check_in_match_attendee(p_match_id uuid,p_attendee_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_scanner uuid := auth.uid();
  v_match public.tournament_matches%rowtype;
  v_team_id uuid;
  v_is_admin boolean;
  v_inserted public.match_attendance%rowtype;
  v_attendance public.match_attendance%rowtype;
begin
  if v_scanner is null then raise exception 'FAWZ_UNAUTHENTICATED' using errcode='42501'; end if;
  if p_match_id is null or p_attendee_user_id is null then raise exception 'FAWZ_VALIDATION_FAILED' using errcode='22023'; end if;

  select * into v_match from public.tournament_matches where id=p_match_id for update;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  if v_match.status not in ('scheduled','live') then raise exception 'FAWZ_ATTENDANCE_MATCH_STATE' using errcode='22023'; end if;
  if v_match.scheduled_at is null then raise exception 'FAWZ_ATTENDANCE_MISSING_TIME' using errcode='22023'; end if;
  if now() < v_match.scheduled_at-interval '90 minutes' or now() > v_match.scheduled_at+interval '240 minutes' then
    raise exception 'FAWZ_ATTENDANCE_OUTSIDE_WINDOW' using errcode='22023';
  end if;

  select p.team_id into v_team_id
  from public.tournament_participants p
  where p.tournament_id=v_match.tournament_id and p.user_id=p_attendee_user_id
    and p.team_id is not null and p.team_id in (v_match.participant_a_id,v_match.participant_b_id)
  for update;
  if v_team_id is null then raise exception 'FAWZ_ATTENDEE_NOT_ELIGIBLE' using errcode='42501'; end if;

  select public.has_role(v_scanner,'admin') into v_is_admin;
  if not v_is_admin and not exists(
    select 1 from public.tournament_teams t
    where t.id=v_team_id and t.tournament_id=v_match.tournament_id and t.captain_user_id=v_scanner
  ) then raise exception 'FAWZ_SCANNER_FORBIDDEN' using errcode='42501'; end if;

  insert into public.match_attendance(match_id,team_id,user_id,scanned_by,scanned_at)
  values (p_match_id,v_team_id,p_attendee_user_id,v_scanner,now())
  on conflict (match_id,user_id) do nothing returning * into v_inserted;

  if v_inserted.id is not null then
    insert into public.match_attendance_counters(match_id,tournament_id,team_id,count,version,updated_at)
    values (p_match_id,v_match.tournament_id,v_team_id,1,1,now())
    on conflict (match_id,team_id) do update set
      count=public.match_attendance_counters.count+1,
      version=public.match_attendance_counters.version+1,
      updated_at=now();
    v_attendance := v_inserted;
    return jsonb_build_object('schema_version',1,'outcome','checked_in','attendance',to_jsonb(v_attendance));
  end if;

  select * into v_attendance from public.match_attendance where match_id=p_match_id and user_id=p_attendee_user_id;
  return jsonb_build_object('schema_version',1,'outcome','already_checked_in','attendance',to_jsonb(v_attendance));
end $$;

create or replace function public.get_match_attendance_workspace(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_user uuid := auth.uid();
  v_match public.tournament_matches%rowtype;
  v_admin boolean;
  v_captain_team uuid;
begin
  if v_user is null then raise exception 'FAWZ_UNAUTHENTICATED' using errcode='42501'; end if;
  select * into v_match from public.tournament_matches where id=p_match_id;
  if not found then raise exception 'FAWZ_NOT_FOUND' using errcode='P0002'; end if;
  select public.has_role(v_user,'admin') into v_admin;
  select t.id into v_captain_team from public.tournament_teams t
    where t.id in (v_match.participant_a_id,v_match.participant_b_id) and t.captain_user_id=v_user limit 1;

  return jsonb_build_object(
    'capabilities',jsonb_build_object(
      'can_issue_token',true,
      'can_scan',v_admin or v_captain_team is not null,
      'scan_scope',case when v_admin then 'admin' when v_captain_team is not null then 'own_team' else null end,
      'can_view_identified_rows',v_admin or v_captain_team is not null
    ),
    'total_count',coalesce((select sum(c.count) from public.match_attendance_counters c where c.match_id=p_match_id),0),
    'own_attendance',(select to_jsonb(a) from public.match_attendance a where a.match_id=p_match_id and a.user_id=v_user),
    'rows',coalesce((
      select jsonb_agg(to_jsonb(a) order by a.scanned_at,a.id)
      from public.match_attendance a where a.match_id=p_match_id and (v_admin or a.team_id=v_captain_team)
    ),'[]'::jsonb)
  );
end $$;

revoke all on function public.check_in_match_attendee(uuid,uuid) from public,anon;
revoke all on function public.get_match_attendance_workspace(uuid) from public,anon;
grant execute on function public.check_in_match_attendee(uuid,uuid) to authenticated;
grant execute on function public.get_match_attendance_workspace(uuid) to authenticated;

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_attendance') then
    alter publication supabase_realtime add table public.match_attendance;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_attendance_counters') then
    alter publication supabase_realtime add table public.match_attendance_counters;
  end if;
end $$;
