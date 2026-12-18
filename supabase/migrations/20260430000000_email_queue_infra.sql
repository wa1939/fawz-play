-- Email queue infrastructure (restored for fresh installs).
--
-- Later migrations assume these objects already exist: 20260430074252 sets the
-- search_path and revokes EXECUTE on the pgmq wrappers, 20260708072758 binds the
-- notification trigger, and 20260723130000 reads the queue tables directly. The
-- bookkeeping tables (email_send_log, email_send_state, suppressed_emails,
-- email_unsubscribe_tokens) are created later in 20260723110000.
--
-- Only pgmq is required here. pg_net, pg_cron and the vault are Supabase
-- platform extensions configured by the deployment, not by this migration.

create extension if not exists pgmq;

-- Live queues: auth mail is high priority, transactional mail is normal.
-- Creation is idempotent: a re-run or a restored backup must not fail, but any
-- error other than "queue already exists" is raised, never swallowed.
do $$ begin perform pgmq.create('auth_emails');
  exception when duplicate_object then null;
  when others then if sqlerrm ilike '%already exists%' then null; else raise; end if; end $$;
do $$ begin perform pgmq.create('transactional_emails');
  exception when duplicate_object then null;
  when others then if sqlerrm ilike '%already exists%' then null; else raise; end if; end $$;
do $$ begin perform pgmq.create('auth_emails_dlq');
  exception when duplicate_object then null;
  when others then if sqlerrm ilike '%already exists%' then null; else raise; end if; end $$;
do $$ begin perform pgmq.create('transactional_emails_dlq');
  exception when duplicate_object then null;
  when others then if sqlerrm ilike '%already exists%' then null; else raise; end if; end $$;

-- RPC wrappers so Edge Functions can use pgmq through PostgREST, which only
-- exposes functions in the public schema. Every wrapper auto-creates a missing
-- queue on undefined_table (42P01) so mail is never lost if a queue was dropped.
-- All are SECURITY DEFINER with a fixed search_path and are executable by the
-- service role only (20260430074252 re-applies the hardening).
create or replace function public.enqueue_email(queue_name text, payload jsonb)
returns bigint
language plpgsql security definer set search_path = public, pgmq
as $$
begin
  return pgmq.send(queue_name, payload);
exception when undefined_table then
  perform pgmq.create(queue_name);
  return pgmq.send(queue_name, payload);
end;
$$;

create or replace function public.read_email_batch(queue_name text, batch_size int, vt int)
returns table(msg_id bigint, read_ct int, message jsonb)
language plpgsql security definer set search_path = public, pgmq
as $$
begin
  return query select r.msg_id, r.read_ct, r.message from pgmq.read(queue_name, vt, batch_size) r;
exception when undefined_table then
  perform pgmq.create(queue_name);
  return;
end;
$$;

create or replace function public.delete_email(queue_name text, message_id bigint)
returns boolean
language plpgsql security definer set search_path = public, pgmq
as $$
begin
  return pgmq.delete(queue_name, message_id);
exception when undefined_table then
  return false;
end;
$$;

create or replace function public.move_to_dlq(source_queue text, dlq_name text, message_id bigint, payload jsonb)
returns bigint
language plpgsql security definer set search_path = public, pgmq
as $$
declare new_id bigint;
begin
  select pgmq.send(dlq_name, payload) into new_id;
  perform pgmq.delete(source_queue, message_id);
  return new_id;
exception when undefined_table then
  begin
    perform pgmq.create(dlq_name);
  exception when others then
    null;
  end;
  select pgmq.send(dlq_name, payload) into new_id;
  begin
    perform pgmq.delete(source_queue, message_id);
  exception when undefined_table then
    null;
  end;
  return new_id;
end;
$$;

revoke execute on function public.enqueue_email(text, jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_email(text, jsonb) to service_role;
revoke execute on function public.read_email_batch(text, integer, integer) from public, anon, authenticated;
grant execute on function public.read_email_batch(text, integer, integer) to service_role;
revoke execute on function public.delete_email(text, bigint) from public, anon, authenticated;
grant execute on function public.delete_email(text, bigint) to service_role;
revoke execute on function public.move_to_dlq(text, text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.move_to_dlq(text, text, bigint, jsonb) to service_role;

-- Notification push trigger. 20260430074252 revokes EXECUTE on it and
-- 20260708072758 binds it to public.notifications, so it must exist first.
-- This is the same definition as 20260717000100_release_safety_schema.sql
-- (which re-creates it later); without it a fresh install would fail at both
-- points, or fall back to the no-op placeholder in supabase/roles.sql.
-- It does nothing until the deployment stores `push_function_url` and
-- `internal_push_secret` in the vault (docs/DEPLOYMENT.md).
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
  from vault.decrypted_secrets where name = 'push_function_url' limit 1;
  select decrypted_secret into internal_secret
  from vault.decrypted_secrets where name = 'internal_push_secret' limit 1;

  if function_url is null or internal_secret is null then
    return new;
  end if;

  perform net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-push-secret', internal_secret
    ),
    body := jsonb_build_object('notification_id', new.id)
  );
  return new;
end;
$$;

revoke execute on function public.trigger_send_push_notification() from public, anon, authenticated;
