
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS format_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS season_year int,
  ADD COLUMN IF NOT EXISTS roster_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS squad_min int,
  ADD COLUMN IF NOT EXISTS squad_max int;

ALTER TABLE public.tournament_matches
  ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'r1',
  ADD COLUMN IF NOT EXISTS leg smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS sets jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS home_sets smallint,
  ADD COLUMN IF NOT EXISTS away_sets smallint,
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.tournament_groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS best_of smallint;

CREATE INDEX IF NOT EXISTS tournament_matches_tid_stage_idx
  ON public.tournament_matches (tournament_id, stage);

ALTER TABLE public.tournament_teams
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS club_code text,
  ADD COLUMN IF NOT EXISTS seed int;

-- Awards: add missing rank column, widen types, uniqueness
ALTER TABLE public.tournament_awards
  ADD COLUMN IF NOT EXISTS rank int;

ALTER TABLE public.tournament_awards
  DROP CONSTRAINT IF EXISTS tournament_awards_award_type_check;
ALTER TABLE public.tournament_awards
  ADD CONSTRAINT tournament_awards_award_type_check
  CHECK (award_type IN (
    'first_place','second_place','third_place',
    'champion','runner_up',
    'mvp','top_scorer','best_gk','best_coach','best_fan','ideal_team',
    'fair_play','best_player'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS tournament_awards_unique_type_rank
  ON public.tournament_awards (tournament_id, award_type, COALESCE(rank, 1));

-- Clubs allow-list
CREATE TABLE IF NOT EXISTS public.clubs (
  code text PRIMARY KEY,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.clubs TO anon, authenticated;
GRANT ALL ON public.clubs TO service_role;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can view clubs" ON public.clubs;
CREATE POLICY "Anyone can view clubs" ON public.clubs FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage clubs" ON public.clubs;
CREATE POLICY "Admins manage clubs" ON public.clubs FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Historical seasons for pot seeding
CREATE TABLE IF NOT EXISTS public.tournament_team_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sport_id uuid REFERENCES public.sports(id) ON DELETE CASCADE,
  season_year int NOT NULL,
  team_name text NOT NULL,
  final_rank int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.tournament_team_history TO anon, authenticated;
GRANT ALL ON public.tournament_team_history TO service_role;
ALTER TABLE public.tournament_team_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can view team history" ON public.tournament_team_history;
CREATE POLICY "Anyone can view team history" ON public.tournament_team_history FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage team history" ON public.tournament_team_history;
CREATE POLICY "Admins manage team history" ON public.tournament_team_history FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE INDEX IF NOT EXISTS tth_sport_year_idx
  ON public.tournament_team_history (sport_id, season_year, final_rank);

-- Profile: 6-month tenure eligibility
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS project_start_date date;

-- ============ FOOTBALL ENGINE ============

CREATE OR REPLACE FUNCTION public.generate_football_pot_draw(p_tournament_id uuid)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team_ids uuid[];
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
  DELETE FROM tournament_matches WHERE tournament_id = p_tournament_id AND stage = 'league';

  SELECT array_agg(id ORDER BY random()) INTO v_team_ids
  FROM tournament_teams WHERE tournament_id = p_tournament_id;

  IF v_team_ids IS NULL OR array_length(v_team_ids,1) < 4 THEN
    RAISE EXCEPTION 'Need at least 4 teams for a pot draw';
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
        ORDER BY
          COALESCE(((v_count_map->tt.id::text)->>v_pot::text)::int,0) ASC,
          random()
        LIMIT 1;

        EXIT WHEN v_b IS NULL;

        v_order := v_order + 1;
        INSERT INTO tournament_matches
          (tournament_id, round, match_order, stage, leg,
           participant_a_id, participant_b_id, participant_a_type, status, best_of)
        VALUES
          (p_tournament_id, 1, v_order, 'league', 1,
           v_a, v_b, 'team', 'pending', 1);
        v_created := v_created + 1;

        v_pair_key := LEAST(v_a::text,v_b::text) || '|' || GREATEST(v_a::text,v_b::text);
        v_played := v_played || jsonb_build_object(v_pair_key, true);

        v_count_map := jsonb_set(v_count_map,
          ARRAY[v_a::text, v_pot::text],
          to_jsonb(COALESCE(((v_count_map->v_a::text)->>v_pot::text)::int,0) + 1));
        v_count_map := jsonb_set(v_count_map,
          ARRAY[v_b::text, v_pot::text],
          to_jsonb(COALESCE(((v_count_map->v_b::text)->>v_pot::text)::int,0) + 1));
      END LOOP;
    END LOOP;
  END LOOP;

  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.compute_league_standings(p_tournament_id uuid)
RETURNS TABLE(
  team_id uuid,
  played int, wins int, draws int, losses int,
  gf int, ga int, gd int, points int
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (
    SELECT participant_a_id AS a, participant_b_id AS b,
           NULLIF(score_a,'')::int AS sa, NULLIF(score_b,'')::int AS sb
    FROM tournament_matches
    WHERE tournament_id = p_tournament_id
      AND stage IN ('league','group')
      AND status = 'completed'
      AND participant_a_id IS NOT NULL AND participant_b_id IS NOT NULL
  ),
  rows AS (
    SELECT a AS team_id, sa AS gf, sb AS ga,
      CASE WHEN sa > sb THEN 3 WHEN sa = sb THEN 1 ELSE 0 END AS pts,
      CASE WHEN sa > sb THEN 1 ELSE 0 END AS w,
      CASE WHEN sa = sb THEN 1 ELSE 0 END AS d,
      CASE WHEN sa < sb THEN 1 ELSE 0 END AS l
    FROM m
    UNION ALL
    SELECT b, sb, sa,
      CASE WHEN sb > sa THEN 3 WHEN sa = sb THEN 1 ELSE 0 END,
      CASE WHEN sb > sa THEN 1 ELSE 0 END,
      CASE WHEN sa = sb THEN 1 ELSE 0 END,
      CASE WHEN sb < sa THEN 1 ELSE 0 END
    FROM m
  )
  SELECT r.team_id,
         count(*)::int,
         sum(w)::int, sum(d)::int, sum(l)::int,
         COALESCE(sum(gf),0)::int, COALESCE(sum(ga),0)::int,
         (COALESCE(sum(gf),0) - COALESCE(sum(ga),0))::int,
         sum(pts)::int
  FROM rows r
  GROUP BY r.team_id
  ORDER BY sum(pts) DESC, (COALESCE(sum(gf),0)-COALESCE(sum(ga),0)) DESC,
           COALESCE(sum(gf),0) DESC;
$$;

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
  DELETE FROM tournament_matches
   WHERE tournament_id = p_tournament_id
     AND stage IN ('play_in','qf','sf','final');

  FOR v_team_id IN
    SELECT team_id FROM public.compute_league_standings(p_tournament_id)
  LOOP
    v_rank := v_rank + 1;
    IF v_rank BETWEEN 1 AND 4 THEN v_top := array_append(v_top, v_team_id);
    ELSIF v_rank BETWEEN 5 AND 12 THEN v_playoff := array_append(v_playoff, v_team_id);
    END IF;
  END LOOP;

  FOR i IN 1..LEAST(4, COALESCE(array_length(v_playoff,1),0)/2) LOOP
    v_order := v_order + 1;
    INSERT INTO tournament_matches
      (tournament_id, round, match_order, stage, leg,
       participant_a_id, participant_b_id, participant_a_type, status, best_of)
    VALUES
      (p_tournament_id, 2, v_order, 'play_in', 1,
       v_playoff[i], v_playoff[9-i], 'team', 'pending', 1);
    v_created := v_created + 1;
  END LOOP;

  FOR i IN 1..LEAST(4, COALESCE(array_length(v_top,1),0)) LOOP
    INSERT INTO tournament_matches
      (tournament_id, round, match_order, stage, leg,
       participant_a_id, participant_a_type, status, best_of)
    VALUES
      (p_tournament_id, 3, i, 'qf', 1,
       v_top[i], 'team', 'pending', 1);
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

-- ============ GROUP STAGE (padel/volleyball) ============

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
  DELETE FROM tournament_matches
   WHERE tournament_id = p_tournament_id AND stage = 'group';

  FOR v_group IN
    SELECT id FROM tournament_groups WHERE tournament_id = p_tournament_id ORDER BY created_at
  LOOP
    SELECT array_agg(team_id ORDER BY random()) INTO v_teams
      FROM tournament_group_teams WHERE group_id = v_group.id;
    IF v_teams IS NULL OR array_length(v_teams,1) < 2 THEN CONTINUE; END IF;
    FOR v_i IN 1..array_length(v_teams,1)-1 LOOP
      FOR v_j IN v_i+1..array_length(v_teams,1) LOOP
        v_order := v_order + 1;
        INSERT INTO tournament_matches
          (tournament_id, round, match_order, stage, leg, group_id,
           participant_a_id, participant_b_id, participant_a_type, status, best_of)
        VALUES
          (p_tournament_id, 1, v_order, 'group', 1, v_group.id,
           v_teams[v_i], v_teams[v_j], 'team', 'pending', p_best_of);
        v_created := v_created + 1;
      END LOOP;
    END LOOP;
  END LOOP;
  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.compute_group_standings(p_tournament_id uuid, p_group_id uuid)
RETURNS TABLE(
  team_id uuid,
  played int, wins int, losses int,
  sets_won int, sets_lost int, sets_diff int,
  points int
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (
    SELECT participant_a_id a, participant_b_id b, home_sets ha, away_sets ab,
           NULLIF(score_a,'')::int sa, NULLIF(score_b,'')::int sb, winner_id
    FROM tournament_matches
    WHERE tournament_id = p_tournament_id AND stage='group' AND group_id = p_group_id
      AND status = 'completed'
  ),
  rows AS (
    SELECT a team_id, COALESCE(ha,sa,0) sw, COALESCE(ab,sb,0) sl,
           CASE WHEN winner_id = a THEN 1 ELSE 0 END w,
           CASE WHEN winner_id IS NOT NULL AND winner_id <> a THEN 1 ELSE 0 END l
    FROM m
    UNION ALL
    SELECT b, COALESCE(ab,sb,0), COALESCE(ha,sa,0),
           CASE WHEN winner_id = b THEN 1 ELSE 0 END,
           CASE WHEN winner_id IS NOT NULL AND winner_id <> b THEN 1 ELSE 0 END
    FROM m
  )
  SELECT team_id,
    count(*)::int, sum(w)::int, sum(l)::int,
    COALESCE(sum(sw),0)::int, COALESCE(sum(sl),0)::int,
    (COALESCE(sum(sw),0) - COALESCE(sum(sl),0))::int,
    (sum(w)*2)::int
  FROM rows GROUP BY team_id
  ORDER BY sum(w) DESC, (COALESCE(sum(sw),0)-COALESCE(sum(sl),0)) DESC, COALESCE(sum(sw),0) DESC;
$$;

-- ============ GOVERNANCE ============

CREATE OR REPLACE FUNCTION public.set_roster_lock(p_tournament_id uuid, p_locked boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  UPDATE public.tournaments SET roster_locked = p_locked WHERE id = p_tournament_id;
  UPDATE public.tournament_teams SET is_locked = p_locked WHERE tournament_id = p_tournament_id;
END;
$$;
