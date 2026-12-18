-- Local replay bootstrap for historical migrations that depended on
-- environment-owned objects not declared in the migration history.
--
-- `supabase db push` does not apply this file unless an operator explicitly
-- requests `--include-roles`. Independent migration-history guards make that
-- production path a no-op for each bootstrap object once its own canonical
-- migration history is complete.
-- During an empty replay, the bootstrap creates only the minimum no-login role
-- and inert trigger function required by immutable historical migrations; the
-- canonical migration replaces the inert function before traffic can use it.

do $$
declare
  canonical_notification_migration_applied boolean := false;
  sandbox_history_complete boolean := false;
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute $query$
      select
        exists(
          select 1
          from supabase_migrations.schema_migrations
          where version = '20260717000100'
        ),
        (
          select count(distinct version) = 2
          from supabase_migrations.schema_migrations
          where version in ('20260717113520', '20260717113616')
        )
    $query$
    into
      canonical_notification_migration_applied,
      sandbox_history_complete;
  end if;

  if not sandbox_history_complete
     and not exists (select 1 from pg_roles where rolname = 'sandbox_exec') then
    create role sandbox_exec
      nologin
      nosuperuser
      nocreatedb
      nocreaterole
      noinherit
      noreplication
      nobypassrls;
  end if;

  if not canonical_notification_migration_applied
     and to_regprocedure('public.trigger_send_push_notification()') is null then
    execute $function$
      create function public.trigger_send_push_notification()
      returns trigger
      language plpgsql
      security definer
      set search_path = ''
      as 'begin return new; end'
    $function$;
  end if;
end
$$;
