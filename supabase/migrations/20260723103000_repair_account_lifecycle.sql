-- Harden first activation and reserve OTP verification atomically.
-- The existing claim_football_roster_reservations_after_activation trigger is
-- intentionally preserved; mark_password_set only performs its one null-to-set
-- transition.

alter table public.login_otps
  add column if not exists reservation_id uuid,
  add column if not exists reserved_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.login_otps'::regclass
      and conname='login_otps_reservation_pair_check'
  ) then
    alter table public.login_otps
      add constraint login_otps_reservation_pair_check
      check((reservation_id is null)=(reserved_at is null));
  end if;
end
$$;

-- Legacy Auth triggers still call this function on last_sign_in_at updates.
-- Keep those service-owned triggers installed but inert: password completion is
-- now the only transition allowed to set profiles.activated_at.
create or replace function public.handle_user_activation()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  return new;
end;
$$;

revoke all on function public.handle_user_activation()
  from public,anon,authenticated;

-- Server-only admin flows authorize and provision roles through the service
-- client. Restore only the data privileges those flows exercise.
revoke delete on table public.user_roles from service_role;
grant select,insert,update on table public.user_roles to service_role;

create or replace function public.mark_password_set()
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_profile public.profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode='42501';
  end if;

  select * into v_profile
  from public.profiles profile
  where profile.id=auth.uid()
  for update;

  if not found then
    raise exception 'ACCOUNT_PROFILE_NOT_FOUND' using errcode='42501';
  end if;

  if v_profile.activated_at is null and (
    v_profile.gender not in ('male','female')
    or not exists (
      select 1
      from public.invited_guests athlete
      where lower(trim(athlete.email))=lower(trim(v_profile.email))
        and athlete.gender in ('male','female')
        and athlete.gender=v_profile.gender
    )
  ) then
    raise exception 'ACCOUNT_ACTIVATION_NOT_ROSTERED' using errcode='42501';
  end if;

  update public.profiles
  set
    must_change_password=false,
    activated_at=coalesce(activated_at,clock_timestamp())
  where id=v_profile.id;
end;
$$;

revoke all on function public.mark_password_set() from public,anon;
grant execute on function public.mark_password_set() to authenticated;

create or replace function public.reserve_login_otp(
  p_email text,
  p_code_hash text,
  p_reservation_id uuid
)
returns table(outcome text,otp_id uuid)
language plpgsql
security definer
set search_path=''
as $$
declare
  v_otp public.login_otps%rowtype;
  v_now timestamptz:=clock_timestamp();
  v_next_attempts integer;
begin
  if nullif(lower(trim(p_email)),'') is null
     or nullif(p_code_hash,'') is null
     or p_reservation_id is null then
    return query select 'invalid'::text,null::uuid;
    return;
  end if;

  select * into v_otp
  from public.login_otps otp
  where lower(trim(otp.email))=lower(trim(p_email))
    and otp.used_at is null
  order by otp.created_at desc,otp.id desc
  limit 1
  for update;

  if not found then
    return query select 'missing'::text,null::uuid;
    return;
  end if;

  if v_otp.expires_at<=v_now then
    return query select 'expired'::text,v_otp.id;
    return;
  end if;

  if v_otp.attempts>=5 then
    update public.login_otps
    set used_at=coalesce(used_at,v_now),reservation_id=null,reserved_at=null
    where id=v_otp.id;
    return query select 'locked'::text,v_otp.id;
    return;
  end if;

  if v_otp.reservation_id is not null
     and v_otp.reserved_at>v_now-interval '30 seconds' then
    return query select 'busy'::text,v_otp.id;
    return;
  end if;

  if v_otp.code_hash is distinct from p_code_hash then
    v_next_attempts:=v_otp.attempts+1;
    update public.login_otps
    set
      attempts=v_next_attempts,
      used_at=case when v_next_attempts>=5 then v_now else used_at end,
      reservation_id=null,
      reserved_at=null
    where id=v_otp.id;
    return query select
      case when v_next_attempts>=5 then 'locked' else 'invalid' end::text,
      v_otp.id;
    return;
  end if;

  update public.login_otps
  set reservation_id=p_reservation_id,reserved_at=v_now
  where id=v_otp.id
    and used_at is null;

  if not found then
    return query select 'busy'::text,v_otp.id;
    return;
  end if;

  return query select 'reserved'::text,v_otp.id;
end;
$$;

create or replace function public.finalize_login_otp_reservation(
  p_otp_id uuid,
  p_reservation_id uuid,
  p_consume boolean
)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
begin
  if p_otp_id is null or p_reservation_id is null or p_consume is null then
    return false;
  end if;

  update public.login_otps
  set
    used_at=case when p_consume then clock_timestamp() else null end,
    reservation_id=null,
    reserved_at=null
  where id=p_otp_id
    and used_at is null
    and reservation_id=p_reservation_id
    and reserved_at>clock_timestamp()-interval '30 seconds';

  return found;
end;
$$;

revoke all on function public.reserve_login_otp(text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.reserve_login_otp(text,text,uuid)
  to service_role;

revoke all on function public.finalize_login_otp_reservation(uuid,uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.finalize_login_otp_reservation(uuid,uuid,boolean)
  to service_role;
