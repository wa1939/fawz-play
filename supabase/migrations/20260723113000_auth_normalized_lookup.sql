-- Keep identity lookup behind narrow service-role RPCs so Edge adapters do not
-- need broad roster/profile table reads and wildcard characters stay literal.

create unique index if not exists invited_guests_normalized_email_key
  on public.invited_guests(lower(trim(email)));

create or replace function public.request_signup_lookup_roster(p_email text)
returns table(
  email text,
  full_name_ar text,
  full_name_en text,
  gender text
)
language sql
stable
security definer
set search_path=''
as $$
  select
    athlete.email,
    athlete.full_name_ar,
    athlete.full_name_en,
    athlete.gender
  from public.invited_guests athlete
  where nullif(lower(trim(p_email)),'') is not null
    and lower(trim(athlete.email))=lower(trim(p_email))
  limit 1
$$;

create or replace function public.request_signup_lookup_profile(p_email text)
returns table(
  id uuid,
  email text,
  activated_at timestamptz
)
language sql
stable
security definer
set search_path=''
as $$
  select
    profile.id,
    profile.email,
    profile.activated_at
  from public.profiles profile
  where nullif(lower(trim(p_email)),'') is not null
    and lower(trim(profile.email))=lower(trim(p_email))
  order by profile.id
  limit 1
$$;

revoke all on function public.request_signup_lookup_roster(text)
  from public,anon,authenticated,service_role;
grant execute on function public.request_signup_lookup_roster(text)
  to service_role;

revoke all on function public.request_signup_lookup_profile(text)
  from public,anon,authenticated,service_role;
grant execute on function public.request_signup_lookup_profile(text)
  to service_role;
