-- RETIRED: destructive production reset removed after the athlete roster was loaded.
-- This tombstone intentionally performs no mutation and must never be replaced
-- with broad TRUNCATE/DELETE statements. Use a separately reviewed, narrowly
-- scoped forward operation for any future cleanup.
do $$
begin
  raise exception 'RETIRED_OPERATION: reset_dummy_tournament_data.sql is permanently disabled';
end
$$;
