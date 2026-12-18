-- Extend push_subscriptions. Runtime delivery is wired by the forward safety
-- migration through Vault-backed endpoint and authorization secrets.
alter table public.push_subscriptions
  add column if not exists user_agent text,
  add column if not exists last_used_at timestamptz not null default now();

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname='push_subscriptions_endpoint_key'
  ) then
    alter table public.push_subscriptions
      add constraint push_subscriptions_endpoint_key unique (endpoint);
  end if;
end $$;

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions(user_id);

drop policy if exists "Service role can manage all push subscriptions"
  on public.push_subscriptions;
create policy "Service role can manage all push subscriptions"
  on public.push_subscriptions
  for all
  to public
  using (auth.role()='service_role')
  with check (auth.role()='service_role');

create extension if not exists pg_net;

-- Source hygiene: no project endpoint or credential belongs in migration
-- history. 20260717000100 installs the Vault-backed trigger.
