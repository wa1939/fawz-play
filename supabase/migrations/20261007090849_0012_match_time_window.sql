ALTER TABLE public.tournament_matches ADD COLUMN IF NOT EXISTS scheduled_end_at timestamptz;
COMMENT ON COLUMN public.tournament_matches.scheduled_end_at IS 'Optional end of a play window; when set, UI shows scheduled_at–scheduled_end_at range instead of an exact time.';
CREATE OR REPLACE FUNCTION public.keep_match_window_in_sync()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.scheduled_end_at IS NOT DISTINCT FROM OLD.scheduled_end_at
     AND NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
     AND OLD.scheduled_end_at IS NOT NULL THEN
    IF NEW.scheduled_at IS NULL OR OLD.scheduled_at IS NULL THEN
      NEW.scheduled_end_at := NULL;
    ELSE
      NEW.scheduled_end_at := OLD.scheduled_end_at + (NEW.scheduled_at - OLD.scheduled_at);
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_keep_match_window_in_sync ON public.tournament_matches;
CREATE TRIGGER trg_keep_match_window_in_sync BEFORE UPDATE OF scheduled_at ON public.tournament_matches
FOR EACH ROW EXECUTE FUNCTION public.keep_match_window_in_sync();
