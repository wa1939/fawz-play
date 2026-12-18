-- Allow self-signup for additional registration domains even before they are
-- individually pre-loaded into invited_guests.

create table public.signup_allowed_domains (
  domain text primary key,
  created_at timestamptz not null default now()
);

grant select on public.signup_allowed_domains to service_role;
grant all on public.signup_allowed_domains to service_role;

alter table public.signup_allowed_domains enable row level security;

create policy "Service role manages signup allowed domains"
  on public.signup_allowed_domains
  for all
  to service_role
  using (true)
  with check (true);

insert into public.signup_allowed_domains (domain)
values
  ('example.com'),
  ('example.org')
on conflict (domain) do nothing;

-- Extend roster lookup to also recognize emails from allowed domains.
-- Emails matching an allowed domain but not in invited_guests get a synthetic
-- roster row with null name/gender so they can self-register.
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
  union all
  select
    lower(trim(p_email)),
    null,
    null,
    null
  where nullif(lower(trim(p_email)),'') is not null
    and not exists (
      select 1 from public.invited_guests athlete
      where lower(trim(athlete.email)) = lower(trim(p_email))
    )
    and exists (
      select 1 from public.signup_allowed_domains d
      where split_part(lower(trim(p_email)), '@', 2) = lower(d.domain)
    )
  limit 1
$$;

revoke all on function public.request_signup_lookup_roster(text)
  from public,anon,authenticated,service_role;
grant execute on function public.request_signup_lookup_roster(text)
  to service_role;
