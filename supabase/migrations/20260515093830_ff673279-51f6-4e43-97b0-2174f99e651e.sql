-- Helper: next power of 2
CREATE OR REPLACE FUNCTION public._next_pow2(n int)
RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN n <= 1 THEN 1 ELSE power(2, ceil(log(2, n)))::int END
$$;

-- Trigger: when winner_id is set, advance winner into next round; when cleared, clear next-round slot
CREATE OR REPLACE FUNCTION public.advance_match_winner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_order int;
  v_is_a boolean;
  v_next_match_id uuid;
BEGIN
  IF (TG_OP = 'UPDATE') AND (NEW.winner_id IS DISTINCT FROM OLD.winner_id) THEN
    v_next_order := ceil(NEW.match_order::numeric / 2)::int;
    v_is_a := (NEW.match_order % 2 = 1);

    SELECT id INTO v_next_match_id
    FROM tournament_matches
    WHERE tournament_id = NEW.tournament_id
      AND round = NEW.round + 1
      AND match_order = v_next_order;

    IF v_next_match_id IS NULL THEN
      RETURN NEW; -- final round, no propagation
    END IF;

    IF NEW.winner_id IS NOT NULL THEN
      IF v_is_a THEN
        UPDATE tournament_matches
        SET participant_a_id = NEW.winner_id,
            participant_a_type = NEW.participant_a_type
        WHERE id = v_next_match_id;
      ELSE
        UPDATE tournament_matches
        SET participant_b_id = NEW.winner_id
        WHERE id = v_next_match_id;
      END IF;

      -- If the next match now has both participants and one is NULL bye gone, nothing to do
      -- Auto-advance bye in next match if exactly one slot is filled and the other is permanently empty
      -- Skip — only round-1 byes are auto-advanced.
    ELSE
      -- Clearing: remove the slot we previously filled
      IF v_is_a THEN
        UPDATE tournament_matches
        SET participant_a_id = NULL
        WHERE id = v_next_match_id AND participant_a_id = OLD.winner_id;
      ELSE
        UPDATE tournament_matches
        SET participant_b_id = NULL
        WHERE id = v_next_match_id AND participant_b_id = OLD.winner_id;
      END IF;
      -- Also clear that next match's winner if it depended on us
      UPDATE tournament_matches
      SET winner_id = NULL, status = 'pending'
      WHERE id = v_next_match_id AND winner_id = OLD.winner_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_advance_match_winner ON public.tournament_matches;
CREATE TRIGGER trg_advance_match_winner
AFTER UPDATE OF winner_id ON public.tournament_matches
FOR EACH ROW EXECUTE FUNCTION public.advance_match_winner();

-- Generate full bracket (single elimination)
CREATE OR REPLACE FUNCTION public.generate_full_bracket(p_tournament_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament record;
  v_entity_type text;
  v_entities uuid[];
  v_count int;
  v_bracket_size int;
  v_rounds int;
  v_round int;
  v_matches_in_round int;
  v_i int;
  v_a uuid;
  v_b uuid;
  v_match_id uuid;
BEGIN
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  -- Wipe existing matches
  DELETE FROM tournament_matches WHERE tournament_id = p_tournament_id;

  -- Collect entities
  IF v_tournament.format = 'team' THEN
    v_entity_type := 'team';
    SELECT array_agg(id ORDER BY random()) INTO v_entities
    FROM tournament_teams WHERE tournament_id = p_tournament_id;
  ELSE
    v_entity_type := 'player';
    SELECT array_agg(id ORDER BY random()) INTO v_entities
    FROM tournament_participants WHERE tournament_id = p_tournament_id;
  END IF;

  v_count := COALESCE(array_length(v_entities, 1), 0);
  IF v_count < 2 THEN RAISE EXCEPTION 'Need at least 2 participants'; END IF;

  v_bracket_size := public._next_pow2(v_count);
  v_rounds := log(2, v_bracket_size)::int;

  -- Pad with NULLs (byes)
  WHILE array_length(v_entities, 1) < v_bracket_size LOOP
    v_entities := v_entities || ARRAY[NULL]::uuid[];
  END LOOP;

  -- Round 1
  v_matches_in_round := v_bracket_size / 2;
  FOR v_i IN 0..(v_matches_in_round - 1) LOOP
    v_a := v_entities[v_i*2 + 1];
    v_b := v_entities[v_i*2 + 2];
    INSERT INTO tournament_matches
      (tournament_id, round, match_order, participant_a_id, participant_b_id, participant_a_type, status)
    VALUES
      (p_tournament_id, 1, v_i + 1, v_a, v_b, v_entity_type, 'pending');
  END LOOP;

  -- Rounds 2..final (empty placeholders)
  FOR v_round IN 2..v_rounds LOOP
    v_matches_in_round := v_bracket_size / power(2, v_round)::int;
    FOR v_i IN 1..v_matches_in_round LOOP
      INSERT INTO tournament_matches
        (tournament_id, round, match_order, participant_a_type, status)
      VALUES
        (p_tournament_id, v_round, v_i, v_entity_type, 'pending');
    END LOOP;
  END LOOP;

  -- Auto-advance round-1 byes (one side NULL) — set winner = the non-null side
  FOR v_match_id, v_a, v_b IN
    SELECT id, participant_a_id, participant_b_id
    FROM tournament_matches
    WHERE tournament_id = p_tournament_id AND round = 1
      AND ((participant_a_id IS NULL) <> (participant_b_id IS NULL))
  LOOP
    UPDATE tournament_matches
    SET winner_id = COALESCE(v_a, v_b), status = 'completed'
    WHERE id = v_match_id;
  END LOOP;
END;
$$;

-- Add latecomer entities to an existing bracket: fill bye slots first, then play-in matches
CREATE OR REPLACE FUNCTION public.add_latecomers_to_bracket(p_tournament_id uuid)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament record;
  v_entity_type text;
  v_existing uuid[];
  v_late uuid[];
  v_late_id uuid;
  v_slot record;
  v_added int := 0;
  v_max_round1 int;
  v_next_order int;
  v_new_match_id uuid;
BEGIN
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  -- Existing entity ids already placed in any match
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]) INTO v_existing FROM (
    SELECT participant_a_id AS id FROM tournament_matches
      WHERE tournament_id = p_tournament_id AND participant_a_id IS NOT NULL
    UNION
    SELECT participant_b_id FROM tournament_matches
      WHERE tournament_id = p_tournament_id AND participant_b_id IS NOT NULL
  ) s;

  -- Latecomer entities = all entities not in v_existing
  IF v_tournament.format = 'team' THEN
    v_entity_type := 'team';
    SELECT array_agg(id) INTO v_late
    FROM tournament_teams
    WHERE tournament_id = p_tournament_id AND id <> ALL(v_existing);
  ELSE
    v_entity_type := 'player';
    SELECT array_agg(id) INTO v_late
    FROM tournament_participants
    WHERE tournament_id = p_tournament_id AND id <> ALL(v_existing);
  END IF;

  IF v_late IS NULL OR array_length(v_late, 1) = 0 THEN
    RETURN 0;
  END IF;

  -- Fill empty round-1 slots first (matches without a winner yet)
  FOREACH v_late_id IN ARRAY v_late LOOP
    SELECT id, participant_a_id, participant_b_id, match_order INTO v_slot
    FROM tournament_matches
    WHERE tournament_id = p_tournament_id
      AND round = 1
      AND winner_id IS NULL
      AND (participant_a_id IS NULL OR participant_b_id IS NULL)
    ORDER BY match_order
    LIMIT 1;

    IF FOUND THEN
      IF v_slot.participant_a_id IS NULL THEN
        UPDATE tournament_matches
          SET participant_a_id = v_late_id, participant_a_type = v_entity_type
        WHERE id = v_slot.id;
      ELSE
        UPDATE tournament_matches
          SET participant_b_id = v_late_id
        WHERE id = v_slot.id;
      END IF;
      v_added := v_added + 1;
    ELSE
      -- No empty slots: append a play-in match in round 1
      SELECT COALESCE(MAX(match_order), 0) INTO v_max_round1
      FROM tournament_matches
      WHERE tournament_id = p_tournament_id AND round = 1;

      INSERT INTO tournament_matches
        (tournament_id, round, match_order, participant_a_id, participant_a_type, status)
      VALUES
        (p_tournament_id, 1, v_max_round1 + 1, v_late_id, v_entity_type, 'pending')
      RETURNING id INTO v_new_match_id;
      v_added := v_added + 1;
    END IF;
  END LOOP;

  RETURN v_added;
END;
$$;
