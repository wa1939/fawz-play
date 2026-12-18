begin;
select plan(12);

select ok(has_function_privilege('authenticated','public.check_in_match_attendee(uuid,uuid)','execute'),'authenticated scanner can invoke guarded command');
select ok(not has_function_privilege('anon','public.check_in_match_attendee(uuid,uuid)','execute'),'anonymous cannot invoke check-in');
select ok(has_function_privilege('authenticated','public.get_match_attendance_workspace(uuid)','execute'),'authenticated can request scoped workspace');
select ok(not has_function_privilege('anon','public.get_match_attendance_workspace(uuid)','execute'),'anonymous cannot request attendance workspace');
select ok(not has_table_privilege('authenticated','public.match_attendance','insert'),'browser direct attendance insert is revoked');
select ok(not has_table_privilege('authenticated','public.match_attendance','update'),'browser direct attendance update is revoked');
select ok(not has_table_privilege('authenticated','public.match_attendance','delete'),'browser direct attendance delete is revoked');
select ok(has_table_privilege('authenticated','public.match_attendance','select'),'scoped attendance select remains available');
select ok(has_table_privilege('authenticated','public.match_attendance_counters','select'),'identity-free counters are readable');
select is((select is_nullable from information_schema.columns where table_schema='public' and table_name='match_attendance' and column_name='user_id'),'NO','attendee identity is audit-preserving');
select is((select is_nullable from information_schema.columns where table_schema='public' and table_name='match_attendance' and column_name='scanned_by'),'NO','scanner identity is audit-preserving');
select ok(exists(select 1 from pg_indexes where schemaname='public' and tablename='match_attendance' and indexname='match_attendance_match_user_key'),'one attendance row per match and user');

select * from finish();
rollback;
