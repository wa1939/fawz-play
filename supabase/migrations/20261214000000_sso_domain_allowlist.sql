-- Single sign-on: optional server-side domain allow-list for non-password providers.
--
-- OAuth providers (Google, Microsoft, Okta, Keycloak, custom OIDC, SAML…) are
-- configured in the Supabase dashboard; this migration enforces *who* may sign
-- in with them. While public.sso_allowed_domains is empty, every provider sign-in
-- is accepted (opt-in). Once it has rows, a provider sign-in is only accepted
-- when the email domain matches a row ('*' allows every domain).
--
--   insert into public.sso_allowed_domains (domain) values ('example.com');
--
-- Password, invite and magic-link flows (provider = 'email') are never affected.

create table if not exists public.sso_allowed_domains (
  domain text primary key check (domain = lower(domain) and domain <> ''),
  created_at timestamptz not null default now()
);
revoke all on public.sso_allowed_domains from public, anon, authenticated;
grant select on public.sso_allowed_domains to service_role;

alter table public.profiles add column if not exists auth_provider text;

create or replace function public.assert_sso_domain_allowed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider text;
  v_domain text;
  v_rule_count bigint;
begin
  v_provider := lower(coalesce(new.raw_app_meta_data->>'provider', new.raw_user_meta_data->>'provider', 'email'));
  if v_provider in ('email', '') then
    return new;
  end if;

  v_domain := lower(split_part(coalesce(new.email, ''), '@', 2));
  if v_domain = '' then
    return new;
  end if;

  select count(*) into v_rule_count from public.sso_allowed_domains;
  if v_rule_count = 0 then
    return new;
  end if;

  if exists (select 1 from public.sso_allowed_domains s where s.domain in ('*', v_domain)) then
    return new;
  end if;

  raise exception 'SSO_DOMAIN_NOT_ALLOWED' using errcode = '28000';
end;
$$;
revoke all on function public.assert_sso_domain_allowed() from public, anon, authenticated, service_role;

drop trigger if exists on_auth_user_sso_guard on auth.users;
create trigger on_auth_user_sso_guard
  before insert on auth.users
  for each row execute function public.assert_sso_domain_allowed();

-- Record the authentication provider on the profile for every new user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  roster public.invited_guests%rowtype;
begin
  select * into roster from public.invited_guests where lower(email) = lower(new.email) limit 1;

  insert into public.profiles (id, email, full_name_en, full_name_ar, athlete_number, phone, gender, auth_provider)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name_en',''), nullif(new.raw_user_meta_data->>'name',''), roster.full_name_en),
    coalesce(nullif(new.raw_user_meta_data->>'full_name_ar',''), roster.full_name_ar),
    roster.athlete_number,
    roster.phone,
    roster.gender,
    lower(coalesce(new.raw_app_meta_data->>'provider', 'email'))
  )
  on conflict (id) do update
    set full_name_en    = coalesce(public.profiles.full_name_en, excluded.full_name_en),
        full_name_ar    = coalesce(public.profiles.full_name_ar, excluded.full_name_ar),
        athlete_number = coalesce(public.profiles.athlete_number, excluded.athlete_number),
        phone           = coalesce(public.profiles.phone, excluded.phone),
        gender          = coalesce(public.profiles.gender, excluded.gender),
        auth_provider   = coalesce(excluded.auth_provider, public.profiles.auth_provider);

  return new;
end;
$function$;
