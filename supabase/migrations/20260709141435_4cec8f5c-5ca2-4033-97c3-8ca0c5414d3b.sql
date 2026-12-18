-- Fast per-tournament counts as a view
CREATE OR REPLACE VIEW public.tournaments_overview AS
SELECT
  t.id,
  (SELECT count(*) FROM public.tournament_teams tt WHERE tt.tournament_id = t.id) AS team_count,
  (SELECT count(*) FROM public.tournament_matches tm WHERE tm.tournament_id = t.id AND tm.is_live) AS live_match_count
FROM public.tournaments t;

GRANT SELECT ON public.tournaments_overview TO authenticated, anon;

-- Supporting indexes
CREATE INDEX IF NOT EXISTS tournament_matches_tid_live_idx
  ON public.tournament_matches (tournament_id) WHERE is_live;
CREATE INDEX IF NOT EXISTS tournament_teams_tid_idx
  ON public.tournament_teams (tournament_id);
CREATE INDEX IF NOT EXISTS tournament_participants_tid_uid_idx
  ON public.tournament_participants (tournament_id, user_id);

-- Race-safe team creation: fail loudly if a player was taken between load & submit
CREATE OR REPLACE FUNCTION public.create_team_with_roster(
  p_tournament_id uuid,
  p_team_name text,
  p_captain_role text,
  p_captain_position text,
  p_members jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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

  -- Pre-flight: is the captain already on a different team here?
  SELECT tp.*, p.full_name_en, p.full_name_ar
    INTO v_existing
    FROM tournament_participants tp
    LEFT JOIN profiles p ON p.id = tp.user_id
   WHERE tp.tournament_id = p_tournament_id
     AND tp.user_id = v_captain
     AND tp.team_id IS NOT NULL;
  IF FOUND THEN
    RAISE EXCEPTION 'You are already on a team in this tournament';
  END IF;

  -- Pre-flight: any picked member already on a team?
  IF p_members IS NOT NULL THEN
    FOR v_member IN SELECT * FROM jsonb_array_elements(p_members) LOOP
      v_uid := (v_member->>'user_id')::uuid;
      IF v_uid IS NULL OR v_uid = v_captain THEN CONTINUE; END IF;
      SELECT tp.*, COALESCE(p.full_name_en, p.full_name_ar, p.kunya, v_uid::text) AS display_name
        INTO v_existing
        FROM tournament_participants tp
        LEFT JOIN profiles p ON p.id = tp.user_id
       WHERE tp.tournament_id = p_tournament_id
         AND tp.user_id = v_uid
         AND tp.team_id IS NOT NULL;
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
$function$;
