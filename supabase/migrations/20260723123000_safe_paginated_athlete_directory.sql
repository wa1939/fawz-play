create unique index if not exists invited_guests_normalized_email_key
  on public.invited_guests ((lower(btrim(email))));
create index if not exists profiles_normalized_email_idx
  on public.profiles ((lower(btrim(email))));
create index if not exists invited_guests_directory_order_idx
  on public.invited_guests (
    (lower(coalesce(nullif(btrim(full_name_en),''),nullif(btrim(full_name_ar),''),btrim(email)))),
    id
  );

drop policy if exists "Authenticated can read roster" on public.invited_guests;
drop policy if exists "Authenticated can read roster directory" on public.invited_guests;
revoke select on table public.invited_guests from public,anon,authenticated;
revoke select (
  id,email,full_name_en,full_name_ar,athlete_number,phone,
  created_at,updated_at,gender
) on public.invited_guests from public,anon,authenticated;
revoke select on public.roster_directory from public,anon,authenticated;

create or replace function public.admin_list_roster_page(
  p_search text default '',
  p_activation text default 'all',
  p_gender text default 'all',
  p_limit integer default 60,
  p_after_activation_rank smallint default null,
  p_after_sort_key text default null,
  p_after_id uuid default null
) returns table(
  id uuid,
  email text,
  full_name_ar text,
  full_name_en text,
  gender text,
  athlete_number text,
  phone text,
  activated_at timestamptz,
  updated_at timestamptz,
  created_at timestamptz,
  cursor_activation_rank smallint,
  cursor_sort_key text
)
language plpgsql
stable
security definer
set search_path=public,pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit,60),1),100);
  v_search text := lower(btrim(coalesce(p_search,'')));
begin
  if not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'ADMIN_ONLY' using errcode='42501';
  end if;
  if p_activation not in ('all','activated','pending') then
    raise exception 'INVALID_ACTIVATION_FILTER' using errcode='22023';
  end if;
  if p_gender not in ('all','male','female','missing') then
    raise exception 'INVALID_GENDER_FILTER' using errcode='22023';
  end if;
  if (p_after_sort_key is null) <> (p_after_id is null)
      or (p_after_id is not null and p_after_activation_rank is null) then
    raise exception 'INVALID_DIRECTORY_CURSOR' using errcode='22023';
  end if;

  return query
  with roster as (
    select
      coalesce(profile.id,athlete.id) as person_id,
      coalesce(profile.email,athlete.email) as person_email,
      coalesce(profile.full_name_ar,athlete.full_name_ar) as person_name_ar,
      coalesce(profile.full_name_en,athlete.full_name_en) as person_name_en,
      coalesce(profile.gender,athlete.gender) as person_gender,
      coalesce(profile.athlete_number,athlete.athlete_number) as person_athlete_number,
      coalesce(profile.phone,athlete.phone) as person_phone,
      profile.activated_at as person_activated_at,
      coalesce(profile.updated_at,athlete.updated_at) as person_updated_at,
      coalesce(profile.created_at,athlete.created_at) as person_created_at,
      (case when profile.activated_at is not null then 0 else 1 end)::smallint as activation_rank,
      lower(coalesce(
        nullif(btrim(profile.full_name_en),''),
        nullif(btrim(athlete.full_name_en),''),
        nullif(btrim(profile.full_name_ar),''),
        nullif(btrim(athlete.full_name_ar),''),
        btrim(coalesce(profile.email,athlete.email))
      )) as sort_key
    from public.invited_guests athlete
    full outer join public.profiles profile
      on lower(btrim(profile.email))=lower(btrim(athlete.email))
  )
  select
    roster.person_id,roster.person_email,roster.person_name_ar,roster.person_name_en,
    roster.person_gender,roster.person_athlete_number,roster.person_phone,
    roster.person_activated_at,roster.person_updated_at,roster.person_created_at,
    roster.activation_rank,roster.sort_key
  from roster
  where
    (p_activation='all'
      or (p_activation='activated' and roster.person_activated_at is not null)
      or (p_activation='pending' and roster.person_activated_at is null))
    and (p_gender='all'
      or (p_gender='missing' and roster.person_gender is null)
      or roster.person_gender=p_gender)
    and (v_search=''
      or lower(coalesce(roster.person_name_en,'')) like '%'||v_search||'%'
      or lower(coalesce(roster.person_name_ar,'')) like '%'||v_search||'%'
      or lower(roster.person_email) like '%'||v_search||'%'
      or lower(coalesce(roster.person_athlete_number,'')) like '%'||v_search||'%')
    and (p_after_id is null
      or (roster.activation_rank,roster.sort_key,roster.person_id)
        > (p_after_activation_rank,p_after_sort_key,p_after_id))
  order by roster.activation_rank,roster.sort_key,roster.person_id
  limit v_limit+1;
end
$$;

revoke all on function public.admin_list_roster_page(text,text,text,integer,smallint,text,uuid) from public,anon;
grant execute on function public.admin_list_roster_page(text,text,text,integer,smallint,text,uuid) to authenticated,service_role;

create or replace function public.peer_list_directory_page(
  p_search text default '',
  p_limit integer default 60,
  p_after_sort_key text default null,
  p_after_id uuid default null
) returns table(
  directory_id uuid,
  activated_user_id uuid,
  full_name_ar text,
  full_name_en text,
  avatar_url text,
  pending boolean,
  cursor_sort_key text
)
language plpgsql
stable
security definer
set search_path=public,pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit,60),1),100);
  v_search text := lower(btrim(coalesce(p_search,'')));
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode='42501';
  end if;
  if (p_after_sort_key is null) <> (p_after_id is null) then
    raise exception 'INVALID_DIRECTORY_CURSOR' using errcode='22023';
  end if;

  return query
  with directory as (
    select
      athlete.id as opaque_id,
      case when profile.activated_at is not null then profile.id else null end as user_id,
      coalesce(profile.full_name_ar,athlete.full_name_ar) as name_ar,
      coalesce(profile.full_name_en,athlete.full_name_en) as name_en,
      case when profile.activated_at is not null then profile.avatar_url else null end as safe_avatar_url,
      profile.activated_at is null as is_pending,
      lower(coalesce(
        nullif(btrim(profile.full_name_en),''),
        nullif(btrim(athlete.full_name_en),''),
        nullif(btrim(profile.full_name_ar),''),
        nullif(btrim(athlete.full_name_ar),''),
        athlete.id::text
      )) as sort_key
    from public.invited_guests athlete
    left join public.profiles profile
      on lower(btrim(profile.email))=lower(btrim(athlete.email))
  )
  select
    directory.opaque_id,directory.user_id,directory.name_ar,directory.name_en,
    directory.safe_avatar_url,directory.is_pending,directory.sort_key
  from directory
  where directory.user_id is distinct from auth.uid()
    and (v_search=''
      or lower(coalesce(directory.name_en,'')) like '%'||v_search||'%'
      or lower(coalesce(directory.name_ar,'')) like '%'||v_search||'%')
    and (p_after_id is null
      or (directory.sort_key,directory.opaque_id) > (p_after_sort_key,p_after_id))
  order by directory.sort_key,directory.opaque_id
  limit v_limit+1;
end
$$;

revoke all on function public.peer_list_directory_page(text,integer,text,uuid) from public,anon;
grant execute on function public.peer_list_directory_page(text,integer,text,uuid) to authenticated,service_role;

create table if not exists public.athlete_import_batches(
  id uuid primary key,
  row_count integer not null check(row_count>0),
  payload_digest text not null check(payload_digest ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz not null default now()
);
alter table public.athlete_import_batches
  add column if not exists payload_digest text;
alter table public.athlete_import_batches enable row level security;
revoke all on table public.athlete_import_batches from public,anon,authenticated;

create or replace function public.admin_import_athlete_batch(
  p_batch_id uuid,
  p_rows jsonb
) returns table(applied_count integer,replayed boolean)
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_count integer;
  v_digest text;
  v_existing_count integer;
  v_existing_digest text;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'SERVICE_ROLE_ONLY' using errcode='42501';
  end if;
  if p_batch_id is null or jsonb_typeof(p_rows)<>'array' then
    raise exception 'INVALID_IMPORT_BATCH' using errcode='22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count<1 or v_count>10000 then
    raise exception 'INVALID_IMPORT_BATCH_SIZE' using errcode='22023';
  end if;

  if exists(
    select 1
    from jsonb_to_recordset(p_rows) as row_value(
      email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
    )
    group by lower(btrim(row_value.email))
    having count(*)>1
  ) then
    raise exception 'DUPLICATE_NORMALIZED_ADDRESS' using errcode='22023';
  end if;
  if exists(
    select 1
    from jsonb_to_recordset(p_rows) as row_value(
      email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
    )
    where nullif(btrim(row_value.email),'') is null
      or nullif(btrim(row_value.full_name_en),'') is null
      or nullif(btrim(row_value.full_name_ar),'') is null
      or row_value.gender not in ('male','female')
  ) then
    raise exception 'INVALID_ATHLETE_ROW' using errcode='22023';
  end if;

  select encode(
    extensions.digest(
      convert_to(
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'email',lower(btrim(row_value.email)),
              'full_name_en',btrim(row_value.full_name_en),
              'full_name_ar',btrim(row_value.full_name_ar),
              'gender',row_value.gender,
              'athlete_number',nullif(btrim(row_value.athlete_number),''),
              'phone',nullif(btrim(row_value.phone),'')
            )
            order by lower(btrim(row_value.email))
          )::text,
          '[]'
        ),
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  )
  into v_digest
  from jsonb_to_recordset(p_rows) as row_value(
    email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
  );

  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text,0));
  select batch.row_count,batch.payload_digest
  into v_existing_count,v_existing_digest
  from public.athlete_import_batches batch
  where batch.id=p_batch_id;
  if found then
    if v_existing_digest is null or v_existing_digest is distinct from v_digest then
      raise exception 'IMPORT_BATCH_REPLAY_MISMATCH' using errcode='22023';
    end if;
    return query select v_existing_count,true;
    return;
  end if;

  -- Lock activated profiles in a deterministic order so the import and the
  -- admin correction RPC cannot race around the competition-history guard.
  perform profile.id
  from public.profiles profile
  join jsonb_to_recordset(p_rows) as row_value(
    email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
  ) on lower(btrim(profile.email))=lower(btrim(row_value.email))
  where profile.activated_at is not null
  order by profile.id
  for update of profile;

  if exists(
    select 1
    from public.profiles profile
    join jsonb_to_recordset(p_rows) as row_value(
      email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
    ) on lower(btrim(profile.email))=lower(btrim(row_value.email))
    where profile.activated_at is not null
      and profile.gender is distinct from row_value.gender
      and (
        exists(
          select 1
          from public.tournament_participants participant
          where participant.user_id=profile.id
        )
        or exists(
          select 1
          from public.tournament_teams team
          where team.captain_user_id=profile.id
        )
        or exists(
          select 1
          from public.team_invites invite
          where invite.player_id=profile.id
            and invite.status='pending'
        )
      )
  ) then
    raise exception 'FAWZ_GENDER_CHANGE_CONFLICT: competition history exists' using errcode='23514';
  end if;

  insert into public.invited_guests(email,full_name_en,full_name_ar,gender,athlete_number,phone)
  select
    lower(btrim(row_value.email)),
    btrim(row_value.full_name_en),
    btrim(row_value.full_name_ar),
    row_value.gender,
    nullif(btrim(row_value.athlete_number),''),
    nullif(btrim(row_value.phone),'')
  from jsonb_to_recordset(p_rows) as row_value(
    email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
  )
  on conflict((lower(btrim(email)))) do update
  set email=excluded.email,
      full_name_en=excluded.full_name_en,
      full_name_ar=excluded.full_name_ar,
      gender=excluded.gender,
      athlete_number=excluded.athlete_number,
      phone=excluded.phone,
      updated_at=now();

  update public.profiles profile
  set
    full_name_en=btrim(row_value.full_name_en),
    full_name_ar=btrim(row_value.full_name_ar),
    gender=row_value.gender,
    athlete_number=nullif(btrim(row_value.athlete_number),''),
    phone=nullif(btrim(row_value.phone),''),
    updated_at=clock_timestamp()
  from jsonb_to_recordset(p_rows) as row_value(
    email text,full_name_en text,full_name_ar text,gender text,athlete_number text,phone text
  )
  where profile.activated_at is not null
    and lower(btrim(profile.email))=lower(btrim(row_value.email));

  insert into public.athlete_import_batches(id,row_count,payload_digest)
  values(p_batch_id,v_count,v_digest);
  return query select v_count,false;
end
$$;

revoke all on function public.admin_import_athlete_batch(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_import_athlete_batch(uuid,jsonb) to service_role;

create or replace function public.bootstrap_first_admin(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'SERVICE_ROLE_ONLY' using errcode='42501';
  end if;
  if p_user_id is null then
    raise exception 'INVALID_BOOTSTRAP_TARGET' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('first-admin-bootstrap',0));
  if exists(
    select 1 from public.user_roles role_row
    where role_row.role='admin'::public.app_role
  ) then
    return false;
  end if;
  if not exists(
    select 1
    from auth.users auth_user
    join public.profiles profile on profile.id=auth_user.id
    where auth_user.id=p_user_id
  ) then
    raise exception 'BOOTSTRAP_ACCOUNT_NOT_FOUND' using errcode='22023';
  end if;

  insert into public.user_roles(user_id,role)
  values(p_user_id,'admin'::public.app_role)
  on conflict(user_id,role) do nothing;
  return true;
end
$$;

revoke all on function public.bootstrap_first_admin(uuid)
  from public,anon,authenticated;
grant execute on function public.bootstrap_first_admin(uuid)
  to service_role;
