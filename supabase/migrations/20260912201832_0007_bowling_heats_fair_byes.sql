CREATE OR REPLACE FUNCTION public.admin_generate_bowling_heats(
  p_tournament_id uuid,
  p_expected_version bigint,
  p_random_seed text DEFAULT 'bowling'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament public.tournaments;
  v_slots jsonb;
  v_next jsonb;
  v_byes_list jsonb;
  v_count integer;
  v_heats integer;
  v_byes integer;
  v_round integer := 0;
  v_heat_id uuid;
  v_index integer;
  v_lane integer;
  v_h integer;
  v_i integer;
  v_total integer := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'ESG_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF v_tournament.id IS NULL THEN
    RAISE EXCEPTION 'ESG_TOURNAMENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_tournament.version <> p_expected_version THEN
    RAISE EXCEPTION 'ESG_STALE_VERSION' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bowling_heats WHERE tournament_id = p_tournament_id AND status = 'completed') THEN
    RAISE EXCEPTION 'ESG_HEATS_ALREADY_PLAYED' USING ERRCODE = '23514';
  END IF;
  DELETE FROM public.bowling_heats WHERE tournament_id = p_tournament_id;

  SELECT jsonb_agg(jsonb_build_object('team', team_id) ORDER BY ordering)
    INTO v_slots
  FROM (
    SELECT tt.id AS team_id, md5(p_random_seed || ':' || tt.id::text) AS ordering
    FROM public.tournament_teams tt
    WHERE tt.tournament_id = p_tournament_id
  ) seeded;

  IF v_slots IS NULL OR jsonb_array_length(v_slots) < 2 THEN
    RAISE EXCEPTION 'ESG_NOT_ENOUGH_ENTRANTS' USING ERRCODE = '23514';
  END IF;

  LOOP
    v_count := jsonb_array_length(v_slots);
    EXIT WHEN v_count <= 1;
    v_round := v_round + 1;
    v_heats := v_count / 4;
    IF v_heats = 0 THEN v_heats := 1; END IF;
    v_byes := greatest(v_count - (v_heats * 4), 0);
    v_next := '[]'::jsonb;
    v_byes_list := '[]'::jsonb;
    v_i := 0;
    WHILE v_i < v_byes LOOP
      v_byes_list := v_byes_list || jsonb_build_array(v_slots -> v_i);
      v_i := v_i + 1;
    END LOOP;
    v_h := 0;
    WHILE v_h < v_heats LOOP
      INSERT INTO public.bowling_heats (tournament_id, round, heat_order, venue, venue_address)
      VALUES (p_tournament_id, v_round, v_h + 1, v_tournament.default_venue, v_tournament.default_venue_address)
      RETURNING id INTO v_heat_id;
      v_total := v_total + 1;
      v_lane := 1;
      WHILE v_lane <= 4 LOOP
        v_index := v_byes + (v_h * 4) + (v_lane - 1);
        EXIT WHEN v_index > v_count - 1;
        INSERT INTO public.bowling_heat_entries (heat_id, lane, team_id, source_heat_id)
        VALUES (
          v_heat_id,
          v_lane,
          nullif(v_slots -> v_index ->> 'team', '')::uuid,
          nullif(v_slots -> v_index ->> 'heat', '')::uuid
        );
        v_lane := v_lane + 1;
      END LOOP;
      v_next := v_next || jsonb_build_array(jsonb_build_object('heat', v_heat_id));
      v_h := v_h + 1;
    END LOOP;
    -- Byes join the next round behind that round's winners, so nobody skips two rounds in a row.
    v_slots := v_next || v_byes_list;
  END LOOP;

  UPDATE public.bowling_heats SET stage = 'final' WHERE tournament_id = p_tournament_id AND round = v_round;

  RETURN jsonb_build_object('rounds', v_round, 'heats', v_total, 'entrants', (SELECT count(*) FROM public.tournament_teams WHERE tournament_id = p_tournament_id));
END;
$$;
