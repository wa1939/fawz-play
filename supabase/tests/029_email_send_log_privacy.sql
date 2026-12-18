begin;
select plan(7);

select ok(
  (
    select
      strpos(migration.sql, 'alter table public.email_send_log alter column recipient_email drop not null') > 0
      and strpos(migration.sql, 'alter table public.email_send_log alter column recipient_email drop not null')
        < strpos(migration.sql, 'update public.email_send_log set recipient_email = null')
    from (
      select regexp_replace(
        lower(array_to_string(statements, E'\n')),
        '\s+',
        ' ',
        'g'
      ) as sql
      from supabase_migrations.schema_migrations
      where version = '20260723120000'
    ) migration
  ),
  'recipient nullability is relaxed before preexisting addresses are redacted'
);

select col_is_null(
  'public',
  'email_send_log',
  'recipient_email',
  'the deprecated recipient column is nullable'
);

select ok(
  not exists(
    select 1
    from public.email_send_log
    where recipient_email is not null
  ),
  'existing operational log rows contain no recipient addresses'
);

select ok(
  not exists(
    select 1
    from public.email_send_log
    where error_message is not null
  ),
  'legacy free-text failures are redacted'
);

select has_index(
  'public',
  'email_send_log',
  'idx_email_send_log_message',
  'opaque message correlation remains indexed'
);

select hasnt_index(
  'public',
  'email_send_log',
  'idx_email_send_log_recipient',
  'recipient lookup is removed from the operational log'
);

select lives_ok(
  $$
    insert into public.email_send_log (
      message_id,
      template_name,
      status
    ) values (
      gen_random_uuid()::text,
      'privacy-contract',
      'pending'
    )
  $$,
  'an opaque operational log row needs no recipient address'
);

select * from finish();
rollback;
