CREATE TABLE IF NOT EXISTS private.draw_import_staging (n integer PRIMARY KEY, body text NOT NULL);
REVOKE ALL ON private.draw_import_staging FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sandbox_exec') THEN
    GRANT USAGE ON SCHEMA private TO sandbox_exec;
    GRANT SELECT, INSERT ON private.draw_import_staging TO sandbox_exec;
  END IF;
END $$;
COMMENT ON TABLE private.draw_import_staging IS 'Temporary: one-off admin import of the 2026 draw file.';
