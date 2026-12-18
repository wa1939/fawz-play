begin;
select plan(40);

select ok(
  (
    select pg_get_constraintdef(oid) like '%rate_limited%'
    from pg_constraint
    where conrelid = 'public.email_send_log'::regclass
      and conname = 'email_send_log_status_check'
  ),
  'email send log permits rate-limited outcomes'
);

select ok(
  not (
    select attnotnull
    from pg_attribute
    where attrelid = 'public.email_send_log'::regclass
      and attname = 'recipient_email'
      and not attisdropped
  ),
  'the prerequisite redaction migration makes recipient storage nullable'
);

select has_function(
  'public',
  'record_email_accepted_and_delete',
  array['text', 'bigint', 'text', 'text'],
  'the atomic accepted-and-delete function exists'
);
select has_function(
  'public',
  'record_email_rate_limit',
  array['text', 'text', 'timestamp with time zone'],
  'the atomic rate-limit function exists'
);
select has_function(
  'public',
  'move_email_to_dlq',
  array['text', 'text', 'bigint', 'jsonb', 'text', 'text', 'text'],
  'the atomic DLQ function exists'
);
select has_function(
  'public',
  'email_queue_dispatch',
  array[]::text[],
  'the on-demand queue dispatcher exists'
);
select has_function(
  'public',
  'email_queue_wake',
  array[]::text[],
  'the queue wake trigger function exists'
);
select has_function(
  'public',
  'purge_email_operational_data',
  array['timestamp with time zone'],
  'the bounded operational retention function exists'
);
select is(
  (
    select count(*)::integer
    from cron.job
    where jobname = 'purge-email-operational-data'
      and schedule = '17 2 * * *'
  ),
  1,
  'one daily bounded-retention job is installed'
);

select ok(
  (
    select count(*) = 6
      and bool_and(p.prosecdef)
      and bool_and(
        replace(coalesce(array_to_string(p.proconfig, ','), ''), '"', '')
          = 'search_path='
      )
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'record_email_accepted_and_delete',
        'record_email_rate_limit',
        'move_email_to_dlq',
        'purge_email_operational_data',
        'email_queue_dispatch',
        'email_queue_wake'
      )
  ),
  'all reliability functions are security definer with an empty search path'
);

select ok(
  (
    select bool_and(
      not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and has_function_privilege('service_role', p.oid, 'execute')
    )
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'record_email_accepted_and_delete',
        'record_email_rate_limit',
        'move_email_to_dlq',
        'purge_email_operational_data',
        'email_queue_dispatch',
        'email_queue_wake'
      )
  ),
  'only service role can execute the reliability functions'
);

select is(
  (
    select count(*)::integer
    from pg_trigger
    where not tgisinternal
      and tgname in (
        'email_queue_wake_auth',
        'email_queue_wake_transactional'
      )
  ),
  2,
  'exactly two email queue wake triggers exist'
);

select is(
  (
    select array_agg(n.nspname || '.' || c.relname order by c.relname)
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal
      and t.tgname in (
        'email_queue_wake_auth',
        'email_queue_wake_transactional'
      )
  ),
  array[
    'pgmq.q_auth_emails',
    'pgmq.q_transactional_emails'
  ]::text[],
  'wake triggers bind only to the two intended queues'
);

select ok(
  position(
    'email_queue_service_role_key' in
    pg_get_functiondef('public.email_queue_dispatch()'::regprocedure)
  ) > 0
  and position(
    'email_queue_service_role_key' in
    pg_get_functiondef('public.email_queue_wake()'::regprocedure)
  ) > 0,
  'dispatch functions reference the named Vault entry'
);

select hasnt_table(
  'public',
  'email_delivery_events',
  'no unverified provider delivery-event contract is invented'
);

create temporary table email_reliability_fixture (
  accepted_queue_id bigint,
  rate_queue_id bigint,
  dlq_queue_id bigint
);

insert into email_reliability_fixture (
  accepted_queue_id,
  rate_queue_id,
  dlq_queue_id
)
select
  pgmq.send(
    'auth_emails',
    '{"message_id":"test-accepted-reference"}'::jsonb
  ),
  pgmq.send(
    'auth_emails',
    '{"message_id":"test-rate-reference"}'::jsonb
  ),
  pgmq.send(
    'transactional_emails',
    '{"message_id":"test-dlq-reference"}'::jsonb
  );

select lives_ok(
  $$
    select public.record_email_accepted_and_delete(
      'auth_emails',
      (select accepted_queue_id from email_reliability_fixture),
      'test-accepted-reference',
      'auth_emails'
    )
  $$,
  'provider acceptance and queue deletion persist atomically'
);

select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'test-accepted-reference'
      and status = 'sent'
  ),
  1,
  'accepted provider outcome is recorded once'
);

select is(
  (
    select count(*)::integer
    from pgmq.q_auth_emails
    where msg_id = (
      select accepted_queue_id from email_reliability_fixture
    )
  ),
  0,
  'accepted message is deleted only after its log is recorded'
);

alter table email_reliability_fixture
  add column duplicate_accepted_queue_id bigint;
update email_reliability_fixture
set duplicate_accepted_queue_id = queued.msg_id
from pgmq.send(
  'auth_emails',
  '{"message_id":"test-accepted-reference"}'::jsonb
) as queued(msg_id);

select lives_ok(
  $$
    select public.record_email_accepted_and_delete(
      'auth_emails',
      (select duplicate_accepted_queue_id from email_reliability_fixture),
      'test-accepted-reference',
      'auth_emails'
    )
  $$,
  'duplicate provider acceptance finalizes idempotently'
);

select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'test-accepted-reference'
      and status = 'sent'
  ),
  1,
  'duplicate acceptance keeps one provider-accepted log row'
);

select is(
  (
    select count(*)::integer
    from pgmq.q_auth_emails
    where msg_id = (
      select duplicate_accepted_queue_id from email_reliability_fixture
    )
  ),
  0,
  'duplicate acceptance replay still clears its queue message'
);

select lives_ok(
  $$
    select public.record_email_rate_limit(
      'test-rate-reference',
      'auth_emails',
      now() + interval '2 minutes'
    )
  $$,
  'rate-limit log and cooldown persist atomically'
);

select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'test-rate-reference'
      and status = 'rate_limited'
      and error_message = 'provider_rate_limited'
  ),
  1,
  'rate-limit telemetry stores only its stable code'
);

select ok(
  (
    select retry_after_until > now()
    from public.email_send_state
    where id = 1
  ),
  'rate-limit cooldown is durable'
);

create temporary table email_cooldown_snapshot as
select retry_after_until
from public.email_send_state
where id = 1;

select lives_ok(
  $$
    select public.record_email_rate_limit(
      'test-rate-reference-shorter',
      'auth_emails',
      now() + interval '1 minute'
    )
  $$,
  'a shorter subsequent Retry-After is accepted without shortening cooldown'
);

select is(
  (
    select retry_after_until
    from public.email_send_state
    where id = 1
  ),
  (select retry_after_until from email_cooldown_snapshot),
  'rate-limit cooldown is monotonic'
);

select lives_ok(
  $$
    select public.move_email_to_dlq(
      'transactional_emails',
      'transactional_emails_dlq',
      (select dlq_queue_id from email_reliability_fixture),
      '{"message_id":"test-dlq-reference"}'::jsonb,
      'test-dlq-reference',
      'transactional_emails',
      'max_retries'
    )
  $$,
  'DLQ enqueue, source deletion, and logging persist atomically'
);

select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'test-dlq-reference'
      and status = 'dlq'
      and error_message = 'max_retries'
  ),
  1,
  'DLQ telemetry stores only its stable reason code'
);

select is(
  (
    select count(*)::integer
    from pgmq.q_transactional_emails
    where msg_id = (
      select dlq_queue_id from email_reliability_fixture
    )
  ),
  0,
  'DLQ transition deletes the source message'
);

select is(
  (
    select count(*)::integer
    from pgmq.q_transactional_emails_dlq
    where message ->> 'message_id' = 'test-dlq-reference'
  ),
  1,
  'DLQ transition preserves the queue payload for controlled retry'
);

select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id in (
      'test-accepted-reference',
      'test-rate-reference',
      'test-dlq-reference'
    )
      and recipient_email is not null
  ),
  0,
  'new operational telemetry never stores recipient addresses'
);

insert into public.email_send_log (
  message_id,
  template_name,
  recipient_email,
  status,
  created_at
)
values
  (
    'retention-old-operational',
    'auth_emails',
    null,
    'sent',
    now() - interval '100 days'
  ),
  (
    'retention-fresh-operational',
    'auth_emails',
    null,
    'sent',
    now() - interval '1 day'
  ),
  (
    'retention-old-audit',
    'auth_emails',
    null,
    'bounced',
    now() - interval '100 days'
  );

alter table email_reliability_fixture
  add column retention_old_auth_id bigint,
  add column retention_fresh_auth_id bigint,
  add column retention_old_transactional_id bigint,
  add column retention_fresh_transactional_id bigint;
update email_reliability_fixture
set
  retention_old_auth_id = old_auth.msg_id,
  retention_fresh_auth_id = fresh_auth.msg_id,
  retention_old_transactional_id = old_transactional.msg_id,
  retention_fresh_transactional_id = fresh_transactional.msg_id
from
  pgmq.send(
    'auth_emails_dlq',
    '{"message_id":"retention-old-auth"}'::jsonb
  ) as old_auth(msg_id),
  pgmq.send(
    'auth_emails_dlq',
    '{"message_id":"retention-fresh-auth"}'::jsonb
  ) as fresh_auth(msg_id),
  pgmq.send(
    'transactional_emails_dlq',
    '{"message_id":"retention-old-transactional"}'::jsonb
  ) as old_transactional(msg_id),
  pgmq.send(
    'transactional_emails_dlq',
    '{"message_id":"retention-fresh-transactional"}'::jsonb
  ) as fresh_transactional(msg_id);

update pgmq.q_auth_emails_dlq
set enqueued_at = now() - interval '100 days'
where msg_id = (
  select retention_old_auth_id from email_reliability_fixture
);
update pgmq.q_transactional_emails_dlq
set enqueued_at = now() - interval '100 days'
where msg_id = (
  select retention_old_transactional_id from email_reliability_fixture
);

select throws_ok(
  $$
    select * from public.purge_email_operational_data(
      now() - interval '1 day'
    )
  $$,
  'P0001',
  'email retention must preserve at least 90 days',
  'retention refuses a cutoff that could delete fresh records'
);

select lives_ok(
  $$
    select * from public.purge_email_operational_data(
      now() - interval '90 days'
    )
  $$,
  'retention purges only records outside the minimum window'
);

select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'retention-old-operational'
  ),
  0,
  'old operational log rows are purged'
);
select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'retention-fresh-operational'
  ),
  1,
  'fresh operational log rows are retained'
);
select is(
  (
    select count(*)::integer
    from public.email_send_log
    where message_id = 'retention-old-audit'
      and status = 'bounced'
  ),
  1,
  'audit-critical bounce rows are retained regardless of age'
);
select is(
  (
    select count(*)::integer
    from pgmq.q_auth_emails_dlq
    where msg_id = (
      select retention_old_auth_id from email_reliability_fixture
    )
  ),
  0,
  'old auth DLQ payloads are purged'
);
select is(
  (
    select count(*)::integer
    from pgmq.q_auth_emails_dlq
    where msg_id = (
      select retention_fresh_auth_id from email_reliability_fixture
    )
  ),
  1,
  'fresh auth DLQ payloads are retained'
);
select is(
  (
    select count(*)::integer
    from pgmq.q_transactional_emails_dlq
    where msg_id = (
      select retention_old_transactional_id
      from email_reliability_fixture
    )
  ),
  0,
  'old transactional DLQ payloads are purged'
);
select is(
  (
    select count(*)::integer
    from pgmq.q_transactional_emails_dlq
    where msg_id = (
      select retention_fresh_transactional_id
      from email_reliability_fixture
    )
  ),
  1,
  'fresh transactional DLQ payloads are retained'
);

select * from finish();
rollback;
