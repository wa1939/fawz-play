
-- 1) Auto-advance only for knockout stages
CREATE OR REPLACE FUNCTION public.advance_match_winner()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_next_order int;
  v_is_a boolean;
  v_next_match_id uuid;
BEGIN
  IF (TG_OP = 'UPDATE') AND (NEW.winner_id IS DISTINCT FROM OLD.winner_id) THEN
    -- Skip league/group stages entirely; they use standings, not bracket advancement.
    IF NEW.stage IN ('league','group','play_in') THEN
      RETURN NEW;
    END IF;

    v_next_order := ceil(NEW.match_order::numeric / 2)::int;
    v_is_a := (NEW.match_order % 2 = 1);

    SELECT id INTO v_next_match_id
    FROM tournament_matches
    WHERE tournament_id = NEW.tournament_id
      AND round = NEW.round + 1
      AND match_order = v_next_order;

    IF v_next_match_id IS NULL THEN RETURN NEW; END IF;

    IF NEW.winner_id IS NOT NULL THEN
      IF v_is_a THEN
        UPDATE tournament_matches SET participant_a_id = NEW.winner_id, participant_a_type = NEW.participant_a_type WHERE id = v_next_match_id;
      ELSE
        UPDATE tournament_matches SET participant_b_id = NEW.winner_id WHERE id = v_next_match_id;
      END IF;
    ELSE
      IF v_is_a THEN
        UPDATE tournament_matches SET participant_a_id = NULL WHERE id = v_next_match_id AND participant_a_id = OLD.winner_id;
      ELSE
        UPDATE tournament_matches SET participant_b_id = NULL WHERE id = v_next_match_id AND participant_b_id = OLD.winner_id;
      END IF;
      UPDATE tournament_matches SET winner_id = NULL, status = 'pending'
        WHERE id = v_next_match_id AND winner_id = OLD.winner_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 2) Roster-lock enforcement in team creation
CREATE OR REPLACE FUNCTION public.create_team_with_roster(
  p_tournament_id uuid,
  p_team_name text,
  p_captain_role text,
  p_captain_position text,
  p_members jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team_id uuid;
  v_captain uuid := auth.uid();
  v_member jsonb;
  v_uid uuid;
  v_role text;
  v_pos text;
  v_tournament record;
  v_team_size int;
  v_starters int := 0;
  v_existing record;
  v_conflict_name text;
BEGIN
  IF v_captain IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  IF NOT v_tournament.registration_open THEN RAISE EXCEPTION 'Registration is closed'; END IF;
  IF v_tournament.roster_locked THEN RAISE EXCEPTION 'Rosters are locked by the committee'; END IF;

  v_team_size := v_tournament.team_size;

  IF COALESCE(p_captain_role,'starter') <> 'coach' THEN v_starters := 1; END IF;
  IF p_members IS NOT NULL THEN
    FOR v_member IN SELECT * FROM jsonb_array_elements(p_members) LOOP
      IF COALESCE(v_member->>'role','starter') IN ('starter','captain') THEN
        v_starters := v_starters + 1;
      END IF;
    END LOOP;
  END IF;
  IF v_team_size IS NOT NULL AND v_starters > v_team_size THEN
    RAISE EXCEPTION 'Too many starters: % (max %)', v_starters, v_team_size;
  END IF;

  SELECT tp.*, p.full_name_en, p.full_name_ar INTO v_existing
    FROM tournament_participants tp
    LEFT JOIN profiles p ON p.id = tp.user_id
   WHERE tp.tournament_id = p_tournament_id AND tp.user_id = v_captain AND tp.team_id IS NOT NULL;
  IF FOUND THEN RAISE EXCEPTION 'You are already on a team in this tournament'; END IF;

  IF p_members IS NOT NULL THEN
    FOR v_member IN SELECT * FROM jsonb_array_elements(p_members) LOOP
      v_uid := (v_member->>'user_id')::uuid;
      IF v_uid IS NULL OR v_uid = v_captain THEN CONTINUE; END IF;
      SELECT tp.*, COALESCE(p.full_name_en, p.full_name_ar, p.kunya, v_uid::text) AS display_name INTO v_existing
        FROM tournament_participants tp
        LEFT JOIN profiles p ON p.id = tp.user_id
       WHERE tp.tournament_id = p_tournament_id AND tp.user_id = v_uid AND tp.team_id IS NOT NULL;
      IF FOUND THEN
        v_conflict_name := v_existing.display_name;
        RAISE EXCEPTION 'Player % is already on another team — please remove and try again', v_conflict_name;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO tournament_teams (tournament_id, name, captain_user_id)
  VALUES (p_tournament_id, p_team_name, v_captain)
  RETURNING id INTO v_team_id;

  INSERT INTO tournament_participants (tournament_id, user_id, team_id, is_free_agent, team_role, position)
  VALUES (p_tournament_id, v_captain, v_team_id, false, COALESCE(p_captain_role,'captain'), p_captain_position)
  ON CONFLICT (tournament_id, user_id) DO UPDATE
    SET team_id = EXCLUDED.team_id, is_free_agent = false,
        team_role = EXCLUDED.team_role, position = EXCLUDED.position
  WHERE tournament_participants.team_id IS NULL;

  IF p_members IS NOT NULL THEN
    FOR v_member IN SELECT * FROM jsonb_array_elements(p_members) LOOP
      v_uid := (v_member->>'user_id')::uuid;
      v_role := COALESCE(v_member->>'role','starter');
      v_pos := v_member->>'position';
      IF v_uid IS NULL OR v_uid = v_captain THEN CONTINUE; END IF;

      INSERT INTO tournament_participants (tournament_id, user_id, team_id, is_free_agent, team_role, position)
      VALUES (p_tournament_id, v_uid, v_team_id, false, v_role, v_pos)
      ON CONFLICT (tournament_id, user_id) DO UPDATE
        SET team_id = EXCLUDED.team_id, is_free_agent = false,
            team_role = EXCLUDED.team_role, position = EXCLUDED.position
      WHERE tournament_participants.team_id IS NULL;
    END LOOP;
  END IF;

  RETURN v_team_id;
END;
$$;

-- 3) Admin-gate + louder errors + play-in propagation in football engine
CREATE OR REPLACE FUNCTION public.generate_football_pot_draw(p_tournament_id uuid)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team_ids uuid[];
  v_teams_with_pot int;
  v_a uuid; v_b uuid;
  v_pot int; v_need int;
  v_count_map jsonb := '{}'::jsonb;
  v_played jsonb := '{}'::jsonb;
  v_pair_key text;
  v_order int := 0;
  v_created int := 0;
  v_targets jsonb := '{"1":2,"2":2,"3":1}'::jsonb;
  v_pots int[] := ARRAY[1,2,3,4];
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admins only'; END IF;

  DELETE FROM tournament_matches WHERE tournament_id = p_tournament_id AND stage = 'league';

  SELECT array_agg(id ORDER BY random()) INTO v_team_ids
  FROM tournament_teams WHERE tournament_id = p_tournament_id;

  IF v_team_ids IS NULL OR array_length(v_team_ids,1) < 4 THEN
    RAISE EXCEPTION 'Need at least 4 teams for a pot draw';
  END IF;

  SELECT count(*) INTO v_teams_with_pot
  FROM tournament_teams WHERE tournament_id = p_tournament_id AND pot IS NOT NULL;
  IF v_teams_with_pot = 0 THEN
    RAISE EXCEPTION 'No teams have a pot (1-4) assigned. Set pots first.';
  END IF;

  FOR v_a IN SELECT unnest(v_team_ids) LOOP
    v_count_map := v_count_map || jsonb_build_object(v_a::text, '{"1":0,"2":0,"3":0,"4":0}'::jsonb);
  END LOOP;

  FOR v_a IN SELECT unnest(v_team_ids) LOOP
    FOREACH v_pot IN ARRAY v_pots LOOP
      v_need := COALESCE((v_targets->>v_pot::text)::int, 0);
      WHILE COALESCE(((v_count_map->v_a::text)->>v_pot::text)::int, 0) < v_need LOOP
        SELECT tt.id INTO v_b
        FROM tournament_teams tt
        WHERE tt.tournament_id = p_tournament_id
          AND tt.id <> v_a
          AND COALESCE(tt.pot, 4) = v_pot
          AND NOT (v_played ? (LEAST(v_a::text,tt.id::text) || '|' || GREATEST(v_a::text,tt.id::text)))
        ORDER BY COALESCE(((v_count_map->tt.id::text)->>v_pot::text)::int,0) ASC, random()
        LIMIT 1;

        EXIT WHEN v_b IS NULL;

        v_order := v_order + 1;
        INSERT INTO tournament_matches
          (tournament_id, round, match_order, stage, leg,
           participant_a_id, participant_b_id, participant_a_type, status, best_of)
        VALUES
          (p_tournament_id, 1, v_order, 'league', 1, v_a, v_b, 'team', 'pending', 1);
        v_created := v_created + 1;

        v_pair_key := LEAST(v_a::text,v_b::text) || '|' || GREATEST(v_a::text,v_b::text);
        v_played := v_played || jsonb_build_object(v_pair_key, true);

        v_count_map := jsonb_set(v_count_map, ARRAY[v_a::text, v_pot::text],
          to_jsonb(COALESCE(((v_count_map->v_a::text)->>v_pot::text)::int,0) + 1));
        v_count_map := jsonb_set(v_count_map, ARRAY[v_b::text, v_pot::text],
          to_jsonb(COALESCE(((v_count_map->v_b::text)->>v_pot::text)::int,0) + 1));
      END LOOP;
    END LOOP;
  END LOOP;

  RETURN v_created;
END;
$$;

-- 4) Playoffs: wire play-in winners into QF opponent slot via a trigger
CREATE OR REPLACE FUNCTION public.advance_football_play_in()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_qf_match_order int;
  v_qf_id uuid;
BEGIN
  IF NEW.stage <> 'play_in' THEN RETURN NEW; END IF;
  IF NEW.winner_id IS DISTINCT FROM OLD.winner_id THEN
    -- play_in match_order 1 (5v12) -> QF #1 opponent, 2 (6v11) -> QF #2, 3 (7v10) -> QF #3, 4 (8v9) -> QF #4
    v_qf_match_order := NEW.match_order;
    SELECT id INTO v_qf_id FROM tournament_matches
    WHERE tournament_id = NEW.tournament_id AND stage = 'qf' AND match_order = v_qf_match_order;
    IF v_qf_id IS NULL THEN RETURN NEW; END IF;

    IF NEW.winner_id IS NOT NULL THEN
      UPDATE tournament_matches SET participant_b_id = NEW.winner_id WHERE id = v_qf_id;
    ELSE
      UPDATE tournament_matches SET participant_b_id = NULL, winner_id = NULL, status = 'pending'
       WHERE id = v_qf_id AND participant_b_id = OLD.winner_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_advance_football_play_in ON public.tournament_matches;
CREATE TRIGGER trg_advance_football_play_in
AFTER UPDATE OF winner_id ON public.tournament_matches
FOR EACH ROW EXECUTE FUNCTION public.advance_football_play_in();

-- 5) Admin-gate remaining generators
CREATE OR REPLACE FUNCTION public.generate_football_playoffs(p_tournament_id uuid)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rank int := 0;
  v_team_id uuid;
  v_top uuid[]; v_playoff uuid[];
  v_created int := 0;
  v_order int := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admins only'; END IF;

  DELETE FROM tournament_matches
   WHERE tournament_id = p_tournament_id AND stage IN ('play_in','qf','sf','final');

  FOR v_team_id IN SELECT team_id FROM public.compute_league_standings(p_tournament_id) LOOP
    v_rank := v_rank + 1;
    IF v_rank BETWEEN 1 AND 4 THEN v_top := array_append(v_top, v_team_id);
    ELSIF v_rank BETWEEN 5 AND 12 THEN v_playoff := array_append(v_playoff, v_team_id);
    END IF;
  END LOOP;

  IF array_length(v_top,1) IS NULL OR array_length(v_top,1) < 4 THEN
    RAISE EXCEPTION 'Not enough completed league matches to determine top-4 standings';
  END IF;

  FOR i IN 1..LEAST(4, COALESCE(array_length(v_playoff,1),0)/2) LOOP
    v_order := v_order + 1;
    INSERT INTO tournament_matches
      (tournament_id, round, match_order, stage, leg, participant_a_id, participant_b_id, participant_a_type, status, best_of)
    VALUES
      (p_tournament_id, 2, v_order, 'play_in', 1, v_playoff[i], v_playoff[9-i], 'team', 'pending', 1);
    v_created := v_created + 1;
  END LOOP;

  FOR i IN 1..LEAST(4, COALESCE(array_length(v_top,1),0)) LOOP
    INSERT INTO tournament_matches
      (tournament_id, round, match_order, stage, leg, participant_a_id, participant_a_type, status, best_of)
    VALUES
      (p_tournament_id, 3, i, 'qf', 1, v_top[i], 'team', 'pending', 1);
    v_created := v_created + 1;
  END LOOP;

  FOR i IN 1..2 LOOP
    INSERT INTO tournament_matches (tournament_id, round, match_order, stage, leg, participant_a_type, status, best_of)
    VALUES (p_tournament_id, 4, i, 'sf', 1, 'team', 'pending', 1);
    v_created := v_created + 1;
  END LOOP;
  INSERT INTO tournament_matches (tournament_id, round, match_order, stage, leg, participant_a_type, status, best_of)
  VALUES (p_tournament_id, 5, 1, 'final', 1, 'team', 'pending', 1);
  v_created := v_created + 1;

  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_group_stage(p_tournament_id uuid, p_best_of int DEFAULT 1)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_group record;
  v_teams uuid[];
  v_i int; v_j int;
  v_order int := 0;
  v_created int := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admins only'; END IF;

  DELETE FROM tournament_matches WHERE tournament_id = p_tournament_id AND stage = 'group';

  FOR v_group IN SELECT id FROM tournament_groups WHERE tournament_id = p_tournament_id ORDER BY created_at LOOP
    SELECT array_agg(team_id ORDER BY random()) INTO v_teams
      FROM tournament_group_teams WHERE group_id = v_group.id;
    IF v_teams IS NULL OR array_length(v_teams,1) < 2 THEN CONTINUE; END IF;
    FOR v_i IN 1..array_length(v_teams,1)-1 LOOP
      FOR v_j IN v_i+1..array_length(v_teams,1) LOOP
        v_order := v_order + 1;
        INSERT INTO tournament_matches
          (tournament_id, round, match_order, stage, leg, group_id, participant_a_id, participant_b_id, participant_a_type, status, best_of)
        VALUES
          (p_tournament_id, 1, v_order, 'group', 1, v_group.id, v_teams[v_i], v_teams[v_j], 'team', 'pending', p_best_of);
        v_created := v_created + 1;
      END LOOP;
    END LOOP;
  END LOOP;

  IF v_created = 0 THEN
    RAISE EXCEPTION 'No groups configured for this tournament';
  END IF;
  RETURN v_created;
END;
$$;
