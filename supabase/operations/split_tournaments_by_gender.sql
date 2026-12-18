\set ON_ERROR_STOP on
-- Required psql variables:
--   source_hash    : exact reviewed SHA-256 from gender_division_split.sql
--   original_state : exact reviewed 7-row pre-maintenance state JSON

begin;
select private.split_2026_tournaments_by_gender(
  :'source_hash',
  :'original_state'::jsonb
);
commit;
