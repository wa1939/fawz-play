
-- 1. Add role & position to tournament_participants
ALTER TABLE public.tournament_participants
  ADD COLUMN IF NOT EXISTS team_role text,
  ADD COLUMN IF NOT EXISTS position text;

-- 2. Allow authenticated users to view basic profile info (needed for team building & discovery)
DROP POLICY IF EXISTS "Authenticated users can view basic profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view basic profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

-- 3. New RPC: create team with roster (members with role + position)
CREATE OR REPLACE FUNCTION public.create_team_with_roster(
  p_tournament_id uuid,
  p_team_name text,
  p_captain_role text,
  p_captain_position text,
  p_members jsonb  -- [{user_id, role, position}]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
BEGIN
  IF v_captain IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  IF NOT v_tournament.registration_open THEN RAISE EXCEPTION 'Registration is closed'; END IF;

  v_team_size := v_tournament.team_size;

  -- Count starters (captain always counts as starter unless coach)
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

  INSERT INTO tournament_teams (tournament_id, name, captain_user_id)
  VALUES (p_tournament_id, p_team_name, v_captain)
  RETURNING id INTO v_team_id;

  -- Captain
  INSERT INTO tournament_participants (tournament_id, user_id, team_id, is_free_agent, team_role, position)
  VALUES (p_tournament_id, v_captain, v_team_id, false, COALESCE(p_captain_role,'captain'), p_captain_position)
  ON CONFLICT (tournament_id, user_id) DO UPDATE
    SET team_id = EXCLUDED.team_id, is_free_agent = false,
        team_role = EXCLUDED.team_role, position = EXCLUDED.position;

  -- Members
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
        WHERE tournament_participants.team_id IS NULL
           OR tournament_participants.team_id = EXCLUDED.team_id;
    END LOOP;
  END IF;

  RETURN v_team_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_team_with_roster(uuid, text, text, text, jsonb) TO authenticated;
