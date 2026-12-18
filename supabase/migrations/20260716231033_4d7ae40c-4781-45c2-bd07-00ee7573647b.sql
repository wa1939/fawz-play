-- No-op migration: schema-neutral. Only asserts an existing default to trigger
-- types.ts regeneration from the current Cloud schema. No data or object changes.
DO $$
BEGIN
  PERFORM 1;
END $$;
