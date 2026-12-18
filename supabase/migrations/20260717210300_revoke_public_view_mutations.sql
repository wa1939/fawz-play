-- Public views are read projections. Supabase's default grants included write
-- privileges even on automatically updatable views, which can bypass the
-- intended command/RPC boundary. Keep SELECT grants unchanged and remove every
-- mutation privilege from browser and service API roles.
do $$
declare
  target record;
  role_name text;
begin
  for target in
    select n.nspname as schema_name, c.relname as object_name
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('v','m','f')
  loop
    foreach role_name in array array['PUBLIC','anon','authenticated','service_role'] loop
      execute format(
        'revoke insert, update, delete, truncate on table %I.%I from %s',
        target.schema_name,
        target.object_name,
        case when role_name='PUBLIC' then 'PUBLIC' else quote_ident(role_name) end
      );
    end loop;
  end loop;
end;
$$;
