create schema if not exists tests;

drop function if exists tests.create_user(text);
drop function if exists tests.create_user(text, text);
create or replace function tests.create_user(p_email text, p_gender text default 'male')
returns uuid
language plpgsql
as $$
declare
  user_id uuid := gen_random_uuid();
begin
  if p_gender not in ('male','female') then
    raise exception 'test gender must be male or female';
  end if;
  insert into public.invited_guests(email,full_name_en,gender)
  values(lower(p_email),split_part(p_email,'@',1),p_gender)
  on conflict(email) do update set gender=excluded.gender;
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at
  ) values (
    user_id, '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', p_email, 'local-test-only',
    now(), now(), now()
  );
  insert into public.profiles(id,email,full_name_en,gender)
  values(user_id,lower(p_email),split_part(p_email,'@',1),p_gender)
  on conflict(id) do update
  set email=excluded.email,
      full_name_en=excluded.full_name_en,
      gender=excluded.gender;
  return user_id;
end;
$$;

create or replace function tests.create_invited_athlete(
  p_email text,
  p_gender text default 'male',
  p_name text default null
) returns uuid
language plpgsql
as $$
declare athlete_id uuid;
begin
  if p_gender not in ('male','female') then
    raise exception 'test gender must be male or female';
  end if;
  insert into public.invited_guests(email,full_name_en,gender)
  values(lower(p_email),coalesce(p_name,split_part(p_email,'@',1)),p_gender)
  on conflict(email) do update
  set full_name_en=excluded.full_name_en,gender=excluded.gender
  returning id into athlete_id;
  return athlete_id;
end;
$$;

create or replace function tests.grant_role(user_id uuid, role public.app_role)
returns void
language sql
as $$
  insert into public.user_roles (user_id, role)
  values ($1, $2)
  on conflict (user_id, role) do nothing;
$$;

create or replace function tests.authenticate_as(user_id uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', user_id::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('role', 'authenticated', 'sub', user_id)::text,
    true
  );
  set local role authenticated;
end;
$$;

create or replace function tests.authenticate_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end;
$$;

select plan(1);
select pass('shared pgTAP helpers loaded before dependent tests');
select * from finish();
