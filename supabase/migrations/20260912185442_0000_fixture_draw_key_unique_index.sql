CREATE UNIQUE INDEX IF NOT EXISTS tournament_matches_fixture_draw_key_uidx
  ON public.tournament_matches (fixture_draw_id, fixture_key)
  WHERE fixture_draw_id IS NOT NULL AND fixture_key IS NOT NULL;
