CREATE OR REPLACE FUNCTION public.create_team_with_members(
  p_tournament_id uuid,
  p_team_name text,
  p_member_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id uuid;
  v_captain uuid := auth.uid();
  v_member uuid;
  v_team_size int;
  v_total int;
  v_tournament record;
BEGIN
  IF v_captain IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  IF NOT v_tournament.registration_open THEN RAISE EXCEPTION 'Registration is closed'; END IF;

  v_team_size := v_tournament.team_size;
  v_total := 1 + COALESCE(array_length(p_member_ids, 1), 0);
  IF v_team_size IS NOT NULL AND v_total > v_team_size THEN
    RAISE EXCEPTION 'Team exceeds size limit of %', v_team_size;
  END IF;

  -- Create team
  INSERT INTO tournament_teams (tournament_id, name) VALUES (p_tournament_id, p_team_name)
  RETURNING id INTO v_team_id;

  -- Register / update captain
  INSERT INTO tournament_participants (tournament_id, user_id, team_id, is_free_agent)
  VALUES (p_tournament_id, v_captain, v_team_id, false)
  ON CONFLICT DO NOTHING;

  UPDATE tournament_participants
  SET team_id = v_team_id, is_free_agent = false
  WHERE tournament_id = p_tournament_id AND user_id = v_captain;

  -- Add members
  IF p_member_ids IS NOT NULL THEN
    FOREACH v_member IN ARRAY p_member_ids LOOP
      IF v_member = v_captain THEN CONTINUE; END IF;

      INSERT INTO tournament_participants (tournament_id, user_id, team_id, is_free_agent)
      VALUES (p_tournament_id, v_member, v_team_id, false)
      ON CONFLICT DO NOTHING;

      UPDATE tournament_participants
      SET team_id = v_team_id, is_free_agent = false
      WHERE tournament_id = p_tournament_id
        AND user_id = v_member
        AND (team_id IS NULL OR team_id = v_team_id);
    END LOOP;
  END IF;

  RETURN v_team_id;
END;
$$;
