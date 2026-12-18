CREATE TABLE public.bowling_heats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  round integer NOT NULL,
  heat_order integer NOT NULL,
  stage text NOT NULL DEFAULT 'heat',
  scheduled_at timestamptz,
  venue text,
  venue_address text,
  status text NOT NULL DEFAULT 'scheduled',
  winner_team_id uuid REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
  tiebreak_note text,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bowling_heats_round_positive CHECK (round >= 1),
  CONSTRAINT bowling_heats_stage_valid CHECK (stage IN ('heat','final')),
  CONSTRAINT bowling_heats_status_valid CHECK (status IN ('scheduled','completed')),
  CONSTRAINT bowling_heats_unique_slot UNIQUE (tournament_id, round, heat_order)
);

CREATE TABLE public.bowling_heat_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  heat_id uuid NOT NULL REFERENCES public.bowling_heats(id) ON DELETE CASCADE,
  lane smallint NOT NULL,
  team_id uuid REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  source_heat_id uuid REFERENCES public.bowling_heats(id) ON DELETE CASCADE,
  score integer,
  tiebreak_score integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bowling_heat_entries_lane_valid CHECK (lane BETWEEN 1 AND 4),
  CONSTRAINT bowling_heat_entries_score_valid CHECK (score IS NULL OR (score BETWEEN 0 AND 300)),
  CONSTRAINT bowling_heat_entries_tiebreak_valid CHECK (tiebreak_score IS NULL OR (tiebreak_score BETWEEN 0 AND 300)),
  CONSTRAINT bowling_heat_entries_unique_lane UNIQUE (heat_id, lane)
);

CREATE INDEX bowling_heats_tournament_idx ON public.bowling_heats (tournament_id, round, heat_order);
CREATE INDEX bowling_heat_entries_heat_idx ON public.bowling_heat_entries (heat_id);
CREATE INDEX bowling_heat_entries_source_idx ON public.bowling_heat_entries (source_heat_id);

GRANT SELECT ON public.bowling_heats TO authenticated;
GRANT SELECT ON public.bowling_heat_entries TO authenticated;
GRANT ALL ON public.bowling_heats TO service_role;
GRANT ALL ON public.bowling_heat_entries TO service_role;

ALTER TABLE public.bowling_heats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bowling_heat_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read bowling heats" ON public.bowling_heats FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read bowling heat entries" ON public.bowling_heat_entries FOR SELECT TO authenticated USING (true);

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
    v_i := 0;
    WHILE v_i < v_byes LOOP
      v_next := v_next || jsonb_build_array(v_slots -> v_i);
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
    v_slots := v_next;
  END LOOP;

  UPDATE public.bowling_heats SET stage = 'final' WHERE tournament_id = p_tournament_id AND round = v_round;

  RETURN jsonb_build_object('rounds', v_round, 'heats', v_total, 'entrants', (SELECT count(*) FROM public.tournament_teams WHERE tournament_id = p_tournament_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_bowling_heat_logistics(
  p_heat_id uuid,
  p_expected_version bigint,
  p_scheduled_at timestamptz,
  p_venue text,
  p_venue_address text
) RETURNS public.bowling_heats
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_heat public.bowling_heats;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'ESG_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_heat FROM public.bowling_heats WHERE id = p_heat_id FOR UPDATE;
  IF v_heat.id IS NULL THEN
    RAISE EXCEPTION 'ESG_HEAT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_heat.version <> p_expected_version THEN
    RAISE EXCEPTION 'ESG_STALE_VERSION' USING ERRCODE = '40001';
  END IF;
  IF p_scheduled_at IS NOT NULL AND nullif(btrim(coalesce(p_venue, '')), '') IS NULL THEN
    RAISE EXCEPTION 'ESG_VENUE_REQUIRED' USING ERRCODE = '23514';
  END IF;
  UPDATE public.bowling_heats
     SET scheduled_at = p_scheduled_at,
         venue = nullif(btrim(coalesce(p_venue, '')), ''),
         venue_address = nullif(btrim(coalesce(p_venue_address, '')), ''),
         version = version + 1
   WHERE id = p_heat_id
  RETURNING * INTO v_heat;
  RETURN v_heat;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_submit_bowling_heat_result(
  p_heat_id uuid,
  p_expected_version bigint,
  p_scores jsonb,
  p_winner_team_id uuid,
  p_tiebreak_note text DEFAULT NULL
) RETURNS public.bowling_heats
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_heat public.bowling_heats;
  v_entry_count integer;
  v_score_count integer;
  v_max integer;
  v_top integer;
  v_winner_score integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'ESG_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_heat FROM public.bowling_heats WHERE id = p_heat_id FOR UPDATE;
  IF v_heat.id IS NULL THEN
    RAISE EXCEPTION 'ESG_HEAT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_heat.version <> p_expected_version THEN
    RAISE EXCEPTION 'ESG_STALE_VERSION' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.bowling_heat_entries e
    JOIN public.bowling_heats h ON h.id = e.heat_id
    WHERE e.source_heat_id = p_heat_id AND h.status = 'completed'
  ) THEN
    RAISE EXCEPTION 'ESG_NEXT_HEAT_ALREADY_PLAYED' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bowling_heat_entries WHERE heat_id = p_heat_id AND team_id IS NULL) THEN
    RAISE EXCEPTION 'ESG_HEAT_NOT_READY' USING ERRCODE = '23514';
  END IF;
  IF jsonb_typeof(p_scores) <> 'array' THEN
    RAISE EXCEPTION 'ESG_INVALID_SCORES' USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO v_entry_count FROM public.bowling_heat_entries WHERE heat_id = p_heat_id;
  SELECT count(*) INTO v_score_count
  FROM jsonb_array_elements(p_scores) item
  JOIN public.bowling_heat_entries e
    ON e.heat_id = p_heat_id AND e.team_id = (item ->> 'team_id')::uuid
  WHERE (item ->> 'score') ~ '^[0-9]+$' AND (item ->> 'score')::integer BETWEEN 0 AND 300;
  IF v_score_count <> v_entry_count THEN
    RAISE EXCEPTION 'ESG_INVALID_SCORES' USING ERRCODE = '23514';
  END IF;

  UPDATE public.bowling_heat_entries e
     SET score = (item ->> 'score')::integer,
         tiebreak_score = CASE WHEN (item ->> 'tiebreak_score') ~ '^[0-9]+$' THEN (item ->> 'tiebreak_score')::integer ELSE NULL END
    FROM jsonb_array_elements(p_scores) item
   WHERE e.heat_id = p_heat_id AND e.team_id = (item ->> 'team_id')::uuid;

  SELECT max(score) INTO v_max FROM public.bowling_heat_entries WHERE heat_id = p_heat_id;
  SELECT count(*) INTO v_top FROM public.bowling_heat_entries WHERE heat_id = p_heat_id AND score = v_max;
  SELECT score INTO v_winner_score FROM public.bowling_heat_entries WHERE heat_id = p_heat_id AND team_id = p_winner_team_id;
  IF v_winner_score IS NULL THEN
    RAISE EXCEPTION 'ESG_WINNER_NOT_IN_HEAT' USING ERRCODE = '23514';
  END IF;
  IF v_winner_score <> v_max THEN
    RAISE EXCEPTION 'ESG_WINNER_NOT_TOP_SCORE' USING ERRCODE = '23514';
  END IF;
  IF v_top > 1 AND nullif(btrim(coalesce(p_tiebreak_note, '')), '') IS NULL THEN
    RAISE EXCEPTION 'ESG_TIEBREAK_REASON_REQUIRED' USING ERRCODE = '23514';
  END IF;

  UPDATE public.bowling_heats
     SET status = 'completed',
         winner_team_id = p_winner_team_id,
         tiebreak_note = nullif(btrim(coalesce(p_tiebreak_note, '')), ''),
         decided_by = auth.uid(),
         decided_at = now(),
         version = version + 1
   WHERE id = p_heat_id
  RETURNING * INTO v_heat;

  UPDATE public.bowling_heat_entries
     SET team_id = p_winner_team_id, score = NULL, tiebreak_score = NULL
   WHERE source_heat_id = p_heat_id;

  RETURN v_heat;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_generate_bowling_heats(uuid, bigint, text) FROM public;
REVOKE ALL ON FUNCTION public.admin_update_bowling_heat_logistics(uuid, bigint, timestamptz, text, text) FROM public;
REVOKE ALL ON FUNCTION public.admin_submit_bowling_heat_result(uuid, bigint, jsonb, uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_generate_bowling_heats(uuid, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_bowling_heat_logistics(uuid, bigint, timestamptz, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_submit_bowling_heat_result(uuid, bigint, jsonb, uuid, text) TO authenticated;
