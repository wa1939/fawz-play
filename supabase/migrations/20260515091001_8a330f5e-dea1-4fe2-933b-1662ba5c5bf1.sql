CREATE OR REPLACE FUNCTION public.assign_free_agents_to_teams(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_agent_id uuid;
  v_target_team uuid;
  v_tournament record;
  v_team_size int;
  v_agent_count int;
  v_open_seats int;
  v_new_teams_needed int;
  v_new_team_id uuid;
  v_existing_team_count int;
BEGIN
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  v_team_size := COALESCE(v_tournament.team_size, 2);

  -- Count free agents needing assignment
  SELECT count(*) INTO v_agent_count
  FROM tournament_participants
  WHERE tournament_id = p_tournament_id
    AND is_free_agent = true
    AND team_id IS NULL;

  IF v_agent_count = 0 THEN RETURN; END IF;

  -- Count open seats in existing non-full teams
  SELECT COALESCE(SUM(GREATEST(v_team_size - member_count, 0)), 0)
  INTO v_open_seats
  FROM (
    SELECT tt.id, count(tp.id) AS member_count
    FROM tournament_teams tt
    LEFT JOIN tournament_participants tp ON tp.team_id = tt.id
    WHERE tt.tournament_id = p_tournament_id
    GROUP BY tt.id
  ) s;

  -- Create extra empty teams if open seats are insufficient
  IF v_open_seats < v_agent_count THEN
    SELECT count(*) INTO v_existing_team_count FROM tournament_teams WHERE tournament_id = p_tournament_id;
    v_new_teams_needed := CEIL((v_agent_count - v_open_seats)::numeric / v_team_size);
    FOR i IN 1..v_new_teams_needed LOOP
      INSERT INTO tournament_teams (tournament_id, name)
      VALUES (p_tournament_id, 'Team ' || (v_existing_team_count + i));
    END LOOP;
  END IF;

  -- Assign each free agent (random order) to a non-full team (smallest first, random tiebreak)
  FOR v_agent_id IN
    SELECT id FROM tournament_participants
    WHERE tournament_id = p_tournament_id
      AND is_free_agent = true
      AND team_id IS NULL
    ORDER BY random()
  LOOP
    SELECT tt.id INTO v_target_team
    FROM tournament_teams tt
    LEFT JOIN tournament_participants tp ON tp.team_id = tt.id
    WHERE tt.tournament_id = p_tournament_id
    GROUP BY tt.id
    HAVING count(tp.id) < v_team_size
    ORDER BY count(tp.id) ASC, random()
    LIMIT 1;

    IF v_target_team IS NULL THEN
      -- All teams full; create a new one to absorb remaining
      SELECT count(*) INTO v_existing_team_count FROM tournament_teams WHERE tournament_id = p_tournament_id;
      INSERT INTO tournament_teams (tournament_id, name)
      VALUES (p_tournament_id, 'Team ' || (v_existing_team_count + 1))
      RETURNING id INTO v_target_team;
    END IF;

    UPDATE tournament_participants
    SET team_id = v_target_team, is_free_agent = false
    WHERE id = v_agent_id;
  END LOOP;
END;
$function$;
