
-- Enums
CREATE TYPE public.tournament_format AS ENUM ('solo', 'team', '1v1', 'fitness');
CREATE TYPE public.tournament_status AS ENUM ('upcoming', 'in_progress', 'completed');

-- Tournaments table
CREATE TABLE public.tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_item_id uuid REFERENCES public.schedule_items(id) ON DELETE CASCADE,
  format tournament_format NOT NULL DEFAULT 'solo',
  team_size int,
  registration_open boolean NOT NULL DEFAULT true,
  registration_deadline timestamptz,
  allow_free_agent boolean NOT NULL DEFAULT true,
  max_teams int,
  status tournament_status NOT NULL DEFAULT 'upcoming',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access on tournaments" ON public.tournaments FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authenticated can view tournaments" ON public.tournaments FOR SELECT TO authenticated USING (true);

-- Tournament teams
CREATE TABLE public.tournament_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tournament_teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access on tournament_teams" ON public.tournament_teams FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authenticated can view teams" ON public.tournament_teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can create teams" ON public.tournament_teams FOR INSERT TO authenticated WITH CHECK (true);

-- Tournament participants
CREATE TABLE public.tournament_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  team_id uuid REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
  is_free_agent boolean NOT NULL DEFAULT true,
  registered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tournament_id, user_id)
);
ALTER TABLE public.tournament_participants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access on participants" ON public.tournament_participants FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authenticated can view participants" ON public.tournament_participants FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can register themselves" ON public.tournament_participants FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can unregister themselves" ON public.tournament_participants FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Tournament matches
CREATE TABLE public.tournament_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  round int NOT NULL DEFAULT 1,
  match_order int NOT NULL DEFAULT 1,
  participant_a_id uuid,
  participant_b_id uuid,
  participant_a_type text NOT NULL DEFAULT 'player',
  winner_id uuid,
  score_a text,
  score_b text,
  status text NOT NULL DEFAULT 'pending',
  scheduled_time text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tournament_matches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access on matches" ON public.tournament_matches FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authenticated can view matches" ON public.tournament_matches FOR SELECT TO authenticated USING (true);

-- Tournament results
CREATE TABLE public.tournament_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  participant_id uuid,
  participant_type text NOT NULL DEFAULT 'player',
  placement int NOT NULL,
  score text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tournament_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access on results" ON public.tournament_results FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authenticated can view results" ON public.tournament_results FOR SELECT TO authenticated USING (true);

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_matches;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_results;

-- Function: assign free agents to teams randomly
CREATE OR REPLACE FUNCTION public.assign_free_agents_to_teams(p_tournament_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_ids uuid[];
  v_agent record;
  v_idx int := 0;
  v_team_count int;
  v_tournament record;
BEGIN
  SELECT * INTO v_tournament FROM tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  -- Get existing teams
  SELECT array_agg(id) INTO v_team_ids FROM tournament_teams WHERE tournament_id = p_tournament_id;

  -- If no teams exist, create them based on free agent count and team_size
  IF v_team_ids IS NULL OR array_length(v_team_ids, 1) IS NULL THEN
    DECLARE
      v_agent_count int;
      v_num_teams int;
      v_ts int;
    BEGIN
      v_ts := COALESCE(v_tournament.team_size, 2);
      SELECT count(*) INTO v_agent_count FROM tournament_participants WHERE tournament_id = p_tournament_id AND is_free_agent = true AND team_id IS NULL;
      v_num_teams := GREATEST(CEIL(v_agent_count::numeric / v_ts), 1);
      v_team_ids := ARRAY[]::uuid[];
      FOR i IN 1..v_num_teams LOOP
        INSERT INTO tournament_teams (tournament_id, name) VALUES (p_tournament_id, 'Team ' || i) RETURNING id INTO v_agent.id;
        v_team_ids := v_team_ids || v_agent.id;
      END LOOP;
    END;
  END IF;

  v_team_count := array_length(v_team_ids, 1);

  -- Assign free agents round-robin
  FOR v_agent IN SELECT id FROM tournament_participants WHERE tournament_id = p_tournament_id AND is_free_agent = true AND team_id IS NULL ORDER BY random()
  LOOP
    UPDATE tournament_participants SET team_id = v_team_ids[(v_idx % v_team_count) + 1], is_free_agent = false WHERE id = v_agent.id;
    v_idx := v_idx + 1;
  END LOOP;
END;
$$;
