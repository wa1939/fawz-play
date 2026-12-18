-- Release safety foundation for authoritative tournament commands.
-- This migration is forward-only and intentionally deletes no tournament data.

-- 1. Preflight guards and stable catalog seeds
do $$
declare
  violation_count bigint;
begin
  select count(*) into violation_count
  from public.tournament_matches
  where status is null or status not in (
    'pending','in_progress','draft','scheduled','live','completed','postponed','cancelled'
  );
  if violation_count > 0 then
    raise exception 'release safety: % matches use an unknown lifecycle value', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_matches m
  join public.tournament_teams t
    on t.id in (m.participant_a_id, m.participant_b_id, m.winner_id)
  where t.tournament_id <> m.tournament_id;
  if violation_count > 0 then
    raise exception 'release safety: % match competitors cross tournaments', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_participants p
  join public.tournament_teams t on t.id = p.team_id
  where t.tournament_id <> p.tournament_id;
  if violation_count > 0 then
    raise exception 'release safety: % participant team assignments cross tournaments', violation_count;
  end if;

  select count(*) into violation_count
  from public.team_invites i
  join public.tournament_teams t on t.id = i.team_id
  where t.tournament_id <> i.tournament_id;
  if violation_count > 0 then
    raise exception 'release safety: % team invites cross tournaments', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_group_teams gt
  join public.tournament_groups g on g.id = gt.group_id
  join public.tournament_teams t on t.id = gt.team_id
  where g.tournament_id <> t.tournament_id;
  if violation_count > 0 then
    raise exception 'release safety: % group entries cross tournaments', violation_count;
  end if;

  select count(*) into violation_count
  from public.match_attendance a
  join public.tournament_matches m on m.id = a.match_id
  join public.tournament_teams t on t.id = a.team_id
  where m.tournament_id <> t.tournament_id;
  if violation_count > 0 then
    raise exception 'release safety: % attendance entries cross tournaments', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_awards a
  join public.tournament_teams t on t.id = a.team_id
  where a.tournament_id <> t.tournament_id;
  if violation_count > 0 then
    raise exception 'release safety: % awards cross tournaments', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_matches m
  where m.participant_a_type <> 'team'
     or (m.participant_a_id is not null and not exists (
       select 1 from public.tournament_teams t
       where t.id=m.participant_a_id and t.tournament_id=m.tournament_id
     ))
     or (m.participant_b_id is not null and not exists (
       select 1 from public.tournament_teams t
       where t.id=m.participant_b_id and t.tournament_id=m.tournament_id
     ))
     or (m.winner_id is not null and not exists (
       select 1 from public.tournament_teams t
       where t.id=m.winner_id and t.tournament_id=m.tournament_id
     ));
  if violation_count > 0 then
    raise exception 'release safety: % matches need explicit competitor repair', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_matches m
  join (
    select tournament_id, max(round) as max_round
    from public.tournament_matches
    group by tournament_id
  ) shape using (tournament_id)
  where m.stage = 'r1' and shape.max_round - m.round not between 0 and 4;
  if violation_count > 0 then
    raise exception 'release safety: % legacy r1 matches have an ambiguous bracket shape', violation_count;
  end if;

  select count(*) into violation_count
  from public.tournament_matches
  where stage not in (
    'r1','qf','sf','league','group','play_in','round_of_32','round_of_16',
    'quarterfinal','semifinal','final','manual'
  );
  if violation_count > 0 then
    raise exception 'release safety: % matches use an unknown stage code', violation_count;
  end if;

  select count(*) - count(distinct key) into violation_count from public.sports;
  if violation_count > 0 then
    raise exception 'release safety: % duplicate sport keys exist', violation_count;
  end if;
end;
$$;

insert into public.sports (key, name_ar, name_en, icon, sort_order)
values
  ('football', 'كرة القدم', 'Football', '⚽️', 10),
  ('padel', 'البادل', 'Padel', '🎾', 20),
  ('volleyball', 'كرة الطائرة', 'Volleyball', '🏐', 30),
  ('tennis', 'التنس الأرضي', 'Tennis', '🎾', 40),
  ('bowling', 'البولينج', 'Bowling', '🎳', 50),
  ('cricket', 'الكريكت', 'Cricket', '🏏', 60),
  ('table_tennis', 'تنس الطاولة', 'Table Tennis', '🏓', 70),
  ('esports_fifa', 'إي سبورتس - فيفا', 'eSports — FIFA', '🎮', 80)
on conflict (key) do update
set name_ar=excluded.name_ar,
    name_en=excluded.name_en,
    icon=excluded.icon,
    sort_order=excluded.sort_order;

-- 2. Private authorization helpers
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.require_admin()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null
     or not public.has_role(caller_id, 'admin'::public.app_role) then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  return caller_id;
end;
$$;
revoke all on function private.require_admin() from public, anon, authenticated;

create or replace function private.is_knockout_stage(stage_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select stage_code in (
    'play_in','round_of_32','round_of_16','quarterfinal','semifinal','final'
  );
$$;
revoke all on function private.is_knockout_stage(text) from public, anon, authenticated;

-- 3. Immediate grant, trigger, cron and notification safety repairs
do $$
declare
  routine record;
begin
  for routine in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in (
        'generate_full_bracket','assign_free_agents_to_teams','add_latecomers_to_bracket',
        'generate_football_pot_draw','generate_football_playoffs','generate_group_stage'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', routine.signature);
  end loop;
end;
$$;

drop trigger if exists trg_advance_match_winner on public.tournament_matches;
drop trigger if exists on_match_winner_change on public.tournament_matches;
drop trigger if exists trg_advance_football_play_in on public.tournament_matches;
drop trigger if exists trg_finalize_tournament on public.tournament_matches;

do $$
declare
  obsolete_job bigint;
begin
  if to_regclass('cron.job') is not null then
    select jobid into obsolete_job from cron.job
    where jobname='fawz-schedule-reminders' limit 1;
    if obsolete_job is not null then
      perform cron.unschedule(obsolete_job);
    end if;
  end if;
end;
$$;

create or replace function public.trigger_send_push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  function_url text;
  internal_secret text;
begin
  select decrypted_secret into function_url
  from vault.decrypted_secrets where name='push_function_url' limit 1;
  select decrypted_secret into internal_secret
  from vault.decrypted_secrets where name='internal_push_secret' limit 1;

  if function_url is null or internal_secret is null then
    return new;
  end if;

  perform net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-internal-push-secret', internal_secret
    ),
    body := jsonb_build_object('notification_id', new.id)
  );
  return new;
end;
$$;

drop trigger if exists notifications_send_push on public.notifications;
drop trigger if exists on_notification_insert on public.notifications;
create trigger notifications_send_push
  after insert on public.notifications
  for each row execute function public.trigger_send_push_notification();

-- 4. Lifecycle columns and canonical state
alter table public.tournaments
  add column if not exists rules_code text,
  add column if not exists rules_version integer not null default 1,
  add column if not exists fixture_revision integer not null default 0,
  add column if not exists ranking_revision integer not null default 0,
  add column if not exists fixtures_published_at timestamptz,
  add column if not exists version bigint not null default 0;

update public.tournaments t
set rules_code = case s.key
  when 'football' then 'football_balanced_league_playoffs'
  when 'padel' then 'padel_groups_knockout'
  when 'volleyball' then 'volleyball_groups_knockout'
  when 'bowling' then 'manual_ranked_event'
  when 'tennis' then 'generic_knockout'
  when 'cricket' then 'generic_knockout'
  when 'table_tennis' then 'generic_knockout'
  when 'esports_fifa' then 'generic_knockout'
end
from public.sports s
where s.id=t.sport_id and t.rules_code is null;

do $$
declare unresolved bigint;
begin
  select count(*) into unresolved from public.tournaments where rules_code is null;
  if unresolved > 0 then
    raise exception 'release safety: % tournaments have no deterministic rules profile', unresolved;
  end if;
end;
$$;

alter table public.tournaments alter column rules_code set not null;
alter table public.tournaments
  add constraint tournaments_rules_code_check check (rules_code in (
    'football_balanced_league_playoffs','padel_groups_knockout',
    'volleyball_groups_knockout','generic_knockout','generic_league','manual_ranked_event'
  )),
  add constraint tournaments_rules_version_check check (rules_version > 0),
  add constraint tournaments_fixture_revision_check check (fixture_revision >= 0),
  add constraint tournaments_ranking_revision_check check (ranking_revision >= 0),
  add constraint tournaments_version_check check (version >= 0);

alter table public.tournament_teams
  add column if not exists entry_kind text not null default 'team',
  add column if not exists version bigint not null default 0;
alter table public.tournament_teams
  add constraint tournament_teams_entry_kind_check check (entry_kind in ('team','individual')),
  add constraint tournament_teams_version_check check (version >= 0);

alter table public.tournament_matches
  add column if not exists version bigint not null default 0,
  add column if not exists result_payload jsonb,
  add column if not exists result_revision integer not null default 0,
  add column if not exists completed_at timestamptz,
  add column if not exists status_reason text,
  add column if not exists source_a_match_id uuid,
  add column if not exists source_b_match_id uuid,
  add column if not exists fixture_draw_id uuid,
  add column if not exists fixture_key text;

update public.tournament_matches set status='draft' where status='pending';
update public.tournament_matches set status='live' where status='in_progress';
update public.tournament_matches set completed_at=coalesce(completed_at, created_at)
where status='completed';
update public.tournament_matches set stage='quarterfinal' where stage='qf';
update public.tournament_matches set stage='semifinal' where stage='sf';
with shapes as (
  select tournament_id, max(round) max_round
  from public.tournament_matches group by tournament_id
)
update public.tournament_matches m
set stage = case shapes.max_round - m.round
  when 0 then 'final'
  when 1 then 'semifinal'
  when 2 then 'quarterfinal'
  when 3 then 'round_of_16'
  when 4 then 'round_of_32'
end
from shapes
where m.tournament_id=shapes.tournament_id and m.stage='r1';

alter table public.tournament_matches
  add constraint tournament_matches_version_check check (version >= 0),
  add constraint tournament_matches_result_revision_check check (result_revision >= 0),
  add constraint tournament_matches_result_payload_object_check
    check (result_payload is null or jsonb_typeof(result_payload)='object'),
  add constraint tournament_matches_status_check
    check (status in ('draft','scheduled','live','completed','postponed','cancelled')),
  add constraint tournament_matches_stage_check
    check (stage in (
      'league','group','play_in','round_of_32','round_of_16',
      'quarterfinal','semifinal','final','manual'
    )) not valid,
  add constraint tournament_matches_participant_type_check
    check (participant_a_type='team') not valid,
  add constraint tournament_matches_source_not_self_check
    check (source_a_match_id is distinct from id and source_b_match_id is distinct from id),
  add constraint tournament_matches_source_stage_check
    check (
      (source_a_match_id is null and source_b_match_id is null)
      or private.is_knockout_stage(stage)
    ),
  add constraint tournament_matches_fixture_provenance_check
    check ((fixture_draw_id is null) = (fixture_key is null));

-- 5. Authoritative audit and publication tables
create table public.match_result_history (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null,
  tournament_id uuid not null,
  revision integer not null check (revision > 0),
  old_result jsonb,
  new_result jsonb not null check (jsonb_typeof(new_result)='object'),
  reason text not null,
  acted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (match_id, revision)
);

create table public.match_lineup_publications (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null,
  tournament_id uuid not null,
  team_id uuid not null,
  published_at timestamptz not null default now(),
  published_by uuid references auth.users(id) on delete set null,
  version bigint not null default 0 check (version >= 0),
  created_at timestamptz not null default now(),
  unique (match_id, team_id),
  unique (match_id, tournament_id, team_id)
);

create table public.match_lineups (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null,
  tournament_id uuid not null,
  team_id uuid not null,
  participant_id uuid not null,
  lineup_role text not null check (lineup_role in ('starter','substitute','coach','manager')),
  is_captain boolean not null default false,
  position text,
  shirt_number integer check (shirt_number is null or shirt_number between 0 and 999),
  created_at timestamptz not null default now(),
  unique (match_id, team_id, participant_id)
);

create table public.fixture_draws (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  revision integer not null check (revision > 0),
  idempotency_key uuid not null,
  algorithm_version text not null,
  random_seed text not null,
  team_snapshot_hash text not null,
  source_standings_revision text,
  fixture_manifest jsonb not null check (jsonb_typeof(fixture_manifest)='object'),
  fairness_summary jsonb not null check (jsonb_typeof(fairness_summary)='object'),
  created_by uuid references auth.users(id) on delete set null,
  status text not null check (status in ('draft','published','superseded')),
  published_at timestamptz,
  superseded_at timestamptz,
  superseded_by uuid references auth.users(id) on delete set null,
  superseded_reason text,
  superseded_code text,
  created_at timestamptz not null default now(),
  unique (tournament_id, revision),
  unique (tournament_id, idempotency_key),
  unique (id, tournament_id),
  check (
    (status='superseded' and superseded_at is not null and superseded_reason is not null and superseded_code is not null)
    or (status<>'superseded' and superseded_at is null and superseded_by is null and superseded_reason is null and superseded_code is null)
  )
);

create table public.tournament_rankings (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  revision integer not null check (revision > 0),
  team_id uuid not null,
  rank integer not null check (rank > 0),
  metrics jsonb not null check (jsonb_typeof(metrics)='object'),
  resolution_reason text,
  acted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tournament_id, revision, team_id),
  unique (tournament_id, revision, rank)
);

create table public.tournament_tiebreak_resolutions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  group_id uuid,
  stage text not null check (stage in (
    'league','group','play_in','round_of_32','round_of_16',
    'quarterfinal','semifinal','final','manual'
  )),
  standings_revision text not null,
  resolution_revision integer not null check (resolution_revision > 0),
  ordered_team_ids uuid[] not null,
  reason text not null,
  acted_by uuid references auth.users(id) on delete set null,
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint tournament_tiebreak_resolutions_ordered_teams_check
    check (cardinality(ordered_team_ids) >= 2),
  constraint tournament_tiebreak_resolutions_revision_key
    unique nulls not distinct (tournament_id, group_id, stage, standings_revision, resolution_revision)
);

-- Composite ownership keys and constraints.
alter table public.tournaments add constraint tournaments_id_tournament_key unique (id);
alter table public.tournament_teams add constraint tournament_teams_id_tournament_key unique (id, tournament_id);
alter table public.tournament_participants add constraint tournament_participants_id_tournament_key unique (id, tournament_id);
alter table public.tournament_groups add constraint tournament_groups_id_tournament_key unique (id, tournament_id);
alter table public.tournament_matches add constraint tournament_matches_id_tournament_key unique (id, tournament_id);

alter table public.tournament_participants add constraint tournament_participants_team_ownership_fkey
  foreign key (team_id, tournament_id) references public.tournament_teams(id, tournament_id) not valid;
alter table public.team_invites add constraint team_invites_team_ownership_fkey
  foreign key (team_id, tournament_id) references public.tournament_teams(id, tournament_id) not valid;
alter table public.tournament_awards add constraint tournament_awards_team_ownership_fkey
  foreign key (team_id, tournament_id) references public.tournament_teams(id, tournament_id) not valid;
alter table public.tournament_matches add constraint tournament_matches_team_a_ownership_fkey
  foreign key (participant_a_id, tournament_id) references public.tournament_teams(id, tournament_id) not valid;
alter table public.tournament_matches add constraint tournament_matches_team_b_ownership_fkey
  foreign key (participant_b_id, tournament_id) references public.tournament_teams(id, tournament_id) not valid;
alter table public.tournament_matches add constraint tournament_matches_winner_ownership_fkey
  foreign key (winner_id, tournament_id) references public.tournament_teams(id, tournament_id) not valid;
alter table public.tournament_matches add constraint tournament_matches_group_ownership_fkey
  foreign key (group_id, tournament_id) references public.tournament_groups(id, tournament_id) not valid;
alter table public.tournament_matches add constraint tournament_matches_source_a_ownership_fkey
  foreign key (source_a_match_id, tournament_id) references public.tournament_matches(id, tournament_id) not valid;
alter table public.tournament_matches add constraint tournament_matches_source_b_ownership_fkey
  foreign key (source_b_match_id, tournament_id) references public.tournament_matches(id, tournament_id) not valid;
alter table public.match_result_history add constraint match_result_history_match_ownership_fkey
  foreign key (match_id, tournament_id) references public.tournament_matches(id, tournament_id);
alter table public.match_lineup_publications add constraint match_lineup_publications_match_ownership_fkey
  foreign key (match_id, tournament_id) references public.tournament_matches(id, tournament_id) on delete cascade;
alter table public.match_lineup_publications add constraint match_lineup_publications_team_ownership_fkey
  foreign key (team_id, tournament_id) references public.tournament_teams(id, tournament_id) on delete cascade;
alter table public.match_lineups add constraint match_lineups_publication_fkey
  foreign key (match_id, tournament_id, team_id)
  references public.match_lineup_publications(match_id, tournament_id, team_id) on delete cascade;
alter table public.match_lineups add constraint match_lineups_participant_ownership_fkey
  foreign key (participant_id, tournament_id)
  references public.tournament_participants(id, tournament_id) on delete cascade;
alter table public.tournament_rankings add constraint tournament_rankings_team_ownership_fkey
  foreign key (team_id, tournament_id) references public.tournament_teams(id, tournament_id);
alter table public.tournament_tiebreak_resolutions add constraint tournament_tiebreak_group_ownership_fkey
  foreign key (group_id, tournament_id) references public.tournament_groups(id, tournament_id);
alter table public.tournament_matches add constraint tournament_matches_fixture_draw_ownership_fkey
  foreign key (fixture_draw_id, tournament_id) references public.fixture_draws(id, tournament_id) not valid;

create or replace function private.validate_tiebreak_team_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare invalid_count bigint;
begin
  select count(*) into invalid_count
  from unnest(new.ordered_team_ids) team_id
  left join public.tournament_teams t
    on t.id=team_id and t.tournament_id=new.tournament_id
  where t.id is null;
  if invalid_count > 0 then
    raise exception 'tiebreak resolution contains % teams outside the tournament', invalid_count
      using errcode='23503';
  end if;
  if (select count(distinct team_id) from unnest(new.ordered_team_ids) team_id) < 2 then
    raise exception 'tiebreak resolution requires two distinct teams' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_tiebreak_team_ownership() from public, anon, authenticated;
create trigger validate_tiebreak_team_ownership
before insert or update on public.tournament_tiebreak_resolutions
for each row execute function private.validate_tiebreak_team_ownership();

create unique index tournament_teams_individual_captain_key
  on public.tournament_teams(tournament_id, captain_user_id)
  where entry_kind='individual' and captain_user_id is not null;
create index tournament_matches_tournament_status_schedule_idx
  on public.tournament_matches(tournament_id, status, scheduled_at);
create unique index tournament_matches_fixture_key
  on public.tournament_matches(fixture_draw_id, fixture_key)
  where fixture_draw_id is not null;
create index match_lineup_publications_match_published_idx
  on public.match_lineup_publications(match_id, published_at);
create index match_lineups_match_team_idx on public.match_lineups(match_id, team_id);
create index fixture_draws_tournament_revision_idx on public.fixture_draws(tournament_id, revision desc);
create index match_result_history_tournament_revision_idx on public.match_result_history(tournament_id, revision desc);
create index tournament_rankings_tournament_rank_idx on public.tournament_rankings(tournament_id, rank);

alter table public.tournament_matches validate constraint tournament_matches_stage_check;
alter table public.tournament_matches validate constraint tournament_matches_participant_type_check;
alter table public.tournament_participants validate constraint tournament_participants_team_ownership_fkey;
alter table public.team_invites validate constraint team_invites_team_ownership_fkey;
alter table public.tournament_awards validate constraint tournament_awards_team_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_team_a_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_team_b_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_winner_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_group_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_source_a_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_source_b_ownership_fkey;
alter table public.tournament_matches validate constraint tournament_matches_fixture_draw_ownership_fkey;

-- 6. RLS, least-privilege grants and canonical realtime publication
alter table public.match_result_history enable row level security;
alter table public.match_lineup_publications enable row level security;
alter table public.match_lineups enable row level security;
alter table public.fixture_draws enable row level security;
alter table public.tournament_rankings enable row level security;
alter table public.tournament_tiebreak_resolutions enable row level security;

revoke all on public.match_result_history from public, anon, authenticated;
revoke all on public.match_lineup_publications from public, anon, authenticated;
revoke all on public.match_lineups from public, anon, authenticated;
revoke all on public.fixture_draws from public, anon, authenticated;
revoke all on public.tournament_rankings from public, anon, authenticated;
revoke all on public.tournament_tiebreak_resolutions from public, anon, authenticated;

grant select on public.match_result_history to authenticated;
grant select on public.match_lineup_publications to authenticated;
grant select on public.match_lineups to authenticated;
grant select on public.fixture_draws to authenticated;
grant select on public.tournament_rankings to authenticated;
grant select on public.tournament_tiebreak_resolutions to authenticated;

create policy "admins read result history" on public.match_result_history
for select to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role));
create policy "athletes read published lineup headers" on public.match_lineup_publications
for select to authenticated using (true);
create policy "athletes read published lineup entries" on public.match_lineups
for select to authenticated using (exists (
  select 1 from public.match_lineup_publications p
  where p.match_id=match_lineups.match_id and p.team_id=match_lineups.team_id
));
create policy "athletes read published fixture draws" on public.fixture_draws
for select to authenticated using (
  status='published' or public.has_role(auth.uid(), 'admin'::public.app_role)
);
create policy "athletes read released rankings" on public.tournament_rankings
for select to authenticated using (exists (
  select 1 from public.tournaments t
  where t.id=tournament_rankings.tournament_id
    and (t.fixtures_published_at is not null or t.status::text in ('in_progress','completed'))
));
create policy "admins read tiebreak history" on public.tournament_tiebreak_resolutions
for select to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role));

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'tournaments','tournament_teams','tournament_participants','tournament_groups',
    'fixture_draws','tournament_rankings','tournament_tiebreak_resolutions',
    'tournament_matches','match_events','match_lineup_publications','match_lineups',
    'tournament_awards','team_invites','match_attendance'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename=table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
    execute format('alter table public.%I replica identity full', table_name);
  end loop;
end;
$$;

comment on table public.fixture_draws is 'Immutable, reproducible fixture draw revisions.';
comment on table public.match_result_history is 'Append-only audit of canonical match result revisions.';
comment on table public.match_lineup_publications is 'Explicit public lineup publication headers, including empty lineups.';
comment on function private.require_admin() is 'Owner-only guard for privileged tournament RPCs.';
