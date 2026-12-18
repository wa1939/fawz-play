CREATE OR REPLACE FUNCTION public.assign_free_agents_to_teams(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_team_ids uuid[];
  v_agent_id uuid;
  v_new_team_id uuid;
  v_idx int := 0;
  v_team_count int;
  v_tournament record;
  v_agent_count int;
  v_num_teams int;
  v_ts int;
BEGIN
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  SELECT array_agg(id) INTO v_team_ids FROM tournament_teams WHERE tournament_id = p_tournament_id;

  IF v_team_ids IS NULL OR array_length(v_team_ids, 1) IS NULL THEN
    v_ts := COALESCE(v_tournament.team_size, 2);
    SELECT count(*) INTO v_agent_count
      FROM tournament_participants
      WHERE tournament_id = p_tournament_id
        AND is_free_agent = true
        AND team_id IS NULL;
    v_num_teams := GREATEST(CEIL(v_agent_count::numeric / v_ts), 1);
    v_team_ids := ARRAY[]::uuid[];
    FOR i IN 1..v_num_teams LOOP
      INSERT INTO tournament_teams (tournament_id, name)
        VALUES (p_tournament_id, 'Team ' || i)
        RETURNING id INTO v_new_team_id;
      v_team_ids := v_team_ids || v_new_team_id;
    END LOOP;
  END IF;

  v_team_count := array_length(v_team_ids, 1);

  FOR v_agent_id IN
    SELECT id FROM tournament_participants
    WHERE tournament_id = p_tournament_id
      AND is_free_agent = true
      AND team_id IS NULL
    ORDER BY random()
  LOOP
    UPDATE tournament_participants
      SET team_id = v_team_ids[(v_idx % v_team_count) + 1],
          is_free_agent = false
      WHERE id = v_agent_id;
    v_idx := v_idx + 1;
  END LOOP;
END;
$function$;
