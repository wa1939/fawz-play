DROP INDEX IF EXISTS public.tournament_matches_fixture_draw_key_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS tournament_matches_fixture_draw_key_uidx
  ON public.tournament_matches (fixture_draw_id, fixture_key);
