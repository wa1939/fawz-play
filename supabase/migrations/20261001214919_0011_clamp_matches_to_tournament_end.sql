CREATE OR REPLACE FUNCTION public.shift_schedule_on_tournament_dates()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d integer;
BEGIN
  IF NEW.starts_on IS NOT NULL AND OLD.starts_on IS NOT NULL AND NEW.starts_on <> OLD.starts_on THEN
    d := NEW.starts_on - OLD.starts_on;
    UPDATE public.tournament_matches SET scheduled_at = scheduled_at + make_interval(days => d), version = version + 1
     WHERE tournament_id = NEW.id AND scheduled_at IS NOT NULL AND status NOT IN ('completed','live','cancelled');
    UPDATE public.bowling_heats SET scheduled_at = scheduled_at + make_interval(days => d), version = version + 1
     WHERE tournament_id = NEW.id AND scheduled_at IS NOT NULL AND status NOT IN ('completed','live','cancelled');
  END IF;
  IF NEW.ends_on IS NOT NULL THEN
    UPDATE public.tournament_matches
       SET scheduled_at = ((NEW.ends_on + (scheduled_at AT TIME ZONE COALESCE(NULLIF(current_setting('app.settings.event_timezone',true),''),'UTC'))::time) AT TIME ZONE COALESCE(NULLIF(current_setting('app.settings.event_timezone',true),''),'UTC')), version = version + 1
     WHERE tournament_id = NEW.id AND scheduled_at IS NOT NULL AND status NOT IN ('completed','live','cancelled')
       AND (scheduled_at AT TIME ZONE COALESCE(NULLIF(current_setting('app.settings.event_timezone',true),''),'UTC'))::date > NEW.ends_on;
    UPDATE public.bowling_heats
       SET scheduled_at = ((NEW.ends_on + (scheduled_at AT TIME ZONE COALESCE(NULLIF(current_setting('app.settings.event_timezone',true),''),'UTC'))::time) AT TIME ZONE COALESCE(NULLIF(current_setting('app.settings.event_timezone',true),''),'UTC')), version = version + 1
     WHERE tournament_id = NEW.id AND scheduled_at IS NOT NULL AND status NOT IN ('completed','live','cancelled')
       AND (scheduled_at AT TIME ZONE COALESCE(NULLIF(current_setting('app.settings.event_timezone',true),''),'UTC'))::date > NEW.ends_on;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_shift_schedule_on_tournament_dates ON public.tournaments;
CREATE TRIGGER trg_shift_schedule_on_tournament_dates
AFTER UPDATE OF starts_on, ends_on ON public.tournaments
FOR EACH ROW EXECUTE FUNCTION public.shift_schedule_on_tournament_dates();
