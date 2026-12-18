
ALTER TABLE public.tournaments REPLICA IDENTITY FULL;
ALTER TABLE public.tournament_awards REPLICA IDENTITY FULL;
ALTER TABLE public.tournament_teams REPLICA IDENTITY FULL;

DO $$ BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tournaments; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_awards; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;

CREATE OR REPLACE FUNCTION public.finalize_tournament_on_final()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_round int;
  v_loser_id uuid;
BEGIN
  IF NEW.winner_id IS NULL OR NEW.winner_id IS NOT DISTINCT FROM OLD.winner_id THEN
    RETURN NEW;
  END IF;

  SELECT max(round) INTO v_max_round FROM tournament_matches WHERE tournament_id = NEW.tournament_id;
  IF v_max_round IS NULL OR NEW.round <> v_max_round THEN
    RETURN NEW;
  END IF;

  v_loser_id := CASE WHEN NEW.winner_id = NEW.participant_a_id THEN NEW.participant_b_id ELSE NEW.participant_a_id END;

  UPDATE tournaments
     SET status = 'completed',
         ends_on = COALESCE(ends_on, CURRENT_DATE),
         mvp_participant_id = COALESCE(mvp_participant_id, NEW.mvp_participant_id)
   WHERE id = NEW.tournament_id;

  INSERT INTO tournament_awards (tournament_id, award_type, team_id, rank)
  SELECT NEW.tournament_id, 'champion', NEW.winner_id, 1
  WHERE NOT EXISTS (
    SELECT 1 FROM tournament_awards WHERE tournament_id = NEW.tournament_id AND award_type = 'champion'
  );

  IF v_loser_id IS NOT NULL THEN
    INSERT INTO tournament_awards (tournament_id, award_type, team_id, rank)
    SELECT NEW.tournament_id, 'runner_up', v_loser_id, 2
    WHERE NOT EXISTS (
      SELECT 1 FROM tournament_awards WHERE tournament_id = NEW.tournament_id AND award_type = 'runner_up'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_finalize_tournament ON public.tournament_matches;
CREATE TRIGGER trg_finalize_tournament
AFTER UPDATE OF winner_id ON public.tournament_matches
FOR EACH ROW EXECUTE FUNCTION public.finalize_tournament_on_final();
