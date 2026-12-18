-- Email operational tables.
-- These were originally created outside the migration chain (builder-platform DB
-- tooling), which made a fresh `supabase db reset` fail at 20260723120000. This
-- baseline reproduces the production shape so the chain is self-sufficient.

create table if not exists public.email_send_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  message_id text,
  template_name text not null,
  recipient_email text,
  status text not null default 'pending',
  error_message text,
  metadata jsonb
);
create index if not exists idx_email_send_log_recipient on public.email_send_log(recipient_email);
create index if not exists idx_email_send_log_message on public.email_send_log(message_id);
create index if not exists idx_email_send_log_status on public.email_send_log(status);
revoke all on public.email_send_log from public, anon, authenticated;
grant all on public.email_send_log to service_role;

create table if not exists public.email_send_state (
  id integer primary key check (id = 1),
  batch_size integer not null default 25,
  send_delay_ms integer not null default 0,
  auth_email_ttl_minutes integer not null default 60,
  transactional_email_ttl_minutes integer not null default 60,
  retry_after_until timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.email_send_state (id) values (1) on conflict (id) do nothing;
revoke all on public.email_send_state from public, anon, authenticated;
grant all on public.email_send_state to service_role;

create table if not exists public.suppressed_emails (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  reason text not null,
  metadata jsonb,
  created_at timestamptz not null default now()
);
revoke all on public.suppressed_emails from public, anon, authenticated;
grant all on public.suppressed_emails to service_role;

create table if not exists public.email_unsubscribe_tokens (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token text not null unique,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_email_unsubscribe_tokens_email on public.email_unsubscribe_tokens(email);
revoke all on public.email_unsubscribe_tokens from public, anon, authenticated;
grant all on public.email_unsubscribe_tokens to service_role;
