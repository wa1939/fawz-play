insert into public.signup_allowed_domains (domain)
values ('example.com'), ('example.org')
on conflict (domain) do nothing;

alter table public.profiles alter column gender drop not null;
