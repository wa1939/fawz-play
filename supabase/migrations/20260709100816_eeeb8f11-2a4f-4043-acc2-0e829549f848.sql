-- =====================================================================
-- Player profiles, free-agent market, invites, venue, spectator RSVPs
-- =====================================================================

CREATE TABLE public.player_sport_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sport_id uuid NOT NULL REFERENCES public.sports(id) ON DELETE CASCADE,
  position text,
  secondary_position text,
  skill_level smallint NOT NULL DEFAULT 3 CHECK (skill_level BETWEEN 1 AND 5),
  years_playing smallint,
  preferred_side text,
  availability text[] NOT NULL DEFAULT ARRAY[]::text[],
  bio text,
  looking_for_team boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, sport_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_sport_profiles TO authenticated;
GRANT ALL ON public.player_sport_profiles TO service_role;
ALTER TABLE public.player_sport_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "psp read all" ON public.player_sport_profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "psp insert own" ON public.player_sport_profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "psp update own" ON public.player_sport_profiles FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "psp delete own" ON public.player_sport_profiles FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "psp admin all" ON public.player_sport_profiles FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_psp_updated BEFORE UPDATE ON public.player_sport_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.player_endorsements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endorser_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sport_id uuid NOT NULL REFERENCES public.sports(id) ON DELETE CASCADE,
  position text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (endorser_id <> player_id),
  UNIQUE (endorser_id, player_id, sport_id)
);
GRANT SELECT, INSERT, DELETE ON public.player_endorsements TO authenticated;
GRANT ALL ON public.player_endorsements TO service_role;
ALTER TABLE public.player_endorsements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "endorse read all" ON public.player_endorsements FOR SELECT TO authenticated USING (true);
CREATE POLICY "endorse insert self" ON public.player_endorsements FOR INSERT TO authenticated WITH CHECK (endorser_id = auth.uid());
CREATE POLICY "endorse delete own" ON public.player_endorsements FOR DELETE TO authenticated USING (endorser_id = auth.uid());

CREATE TABLE public.team_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (team_id, player_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_invites TO authenticated;
GRANT ALL ON public.team_invites TO service_role;
ALTER TABLE public.team_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "invites read involved" ON public.team_invites FOR SELECT TO authenticated USING (
  player_id = auth.uid() OR invited_by = auth.uid()
  OR EXISTS (SELECT 1 FROM public.tournament_teams tt WHERE tt.id = team_id AND tt.captain_user_id = auth.uid())
  OR public.has_role(auth.uid(), 'admin')
);
CREATE POLICY "invites insert captain" ON public.team_invites FOR INSERT TO authenticated WITH CHECK (
  invited_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.tournament_teams tt WHERE tt.id = team_id AND tt.captain_user_id = auth.uid())
);
CREATE POLICY "invites update player_or_captain" ON public.team_invites FOR UPDATE TO authenticated USING (
  player_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.tournament_teams tt WHERE tt.id = team_id AND tt.captain_user_id = auth.uid())
);

CREATE TABLE public.captain_shortlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (captain_id, tournament_id, player_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.captain_shortlist TO authenticated;
GRANT ALL ON public.captain_shortlist TO service_role;
ALTER TABLE public.captain_shortlist ENABLE ROW LEVEL SECURITY;
CREATE POLICY "shortlist owner all" ON public.captain_shortlist FOR ALL TO authenticated USING (captain_id = auth.uid()) WITH CHECK (captain_id = auth.uid());

ALTER TABLE public.tournament_matches
  ADD COLUMN IF NOT EXISTS venue_address text,
  ADD COLUMN IF NOT EXISTS venue_lat numeric(9,6),
  ADD COLUMN IF NOT EXISTS venue_lng numeric(9,6);

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS default_venue text,
  ADD COLUMN IF NOT EXISTS default_venue_address text,
  ADD COLUMN IF NOT EXISTS default_venue_lat numeric(9,6),
  ADD COLUMN IF NOT EXISTS default_venue_lng numeric(9,6);

CREATE TABLE public.match_rsvps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.tournament_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('playing','going','interested','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.match_rsvps TO authenticated;
GRANT ALL ON public.match_rsvps TO service_role;
ALTER TABLE public.match_rsvps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rsvps read all" ON public.match_rsvps FOR SELECT TO authenticated USING (true);
CREATE POLICY "rsvps insert own" ON public.match_rsvps FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "rsvps update own" ON public.match_rsvps FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "rsvps delete own" ON public.match_rsvps FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE TRIGGER trg_rsvps_updated BEFORE UPDATE ON public.match_rsvps FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RPCs
CREATE OR REPLACE FUNCTION public.accept_team_invite(p_invite_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_invite record;
BEGIN
  SELECT * INTO v_invite FROM public.team_invites WHERE id = p_invite_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite not found'; END IF;
  IF v_invite.player_id <> auth.uid() THEN RAISE EXCEPTION 'Not your invite'; END IF;
  IF v_invite.status <> 'pending' THEN RAISE EXCEPTION 'Invite is % already', v_invite.status; END IF;
  INSERT INTO public.tournament_participants (tournament_id, user_id, team_id, is_free_agent)
  VALUES (v_invite.tournament_id, v_invite.player_id, v_invite.team_id, false)
  ON CONFLICT (tournament_id, user_id) DO UPDATE SET team_id = EXCLUDED.team_id, is_free_agent = false;
  UPDATE public.team_invites SET status = 'accepted', responded_at = now() WHERE id = p_invite_id;
  UPDATE public.team_invites SET status = 'cancelled', responded_at = now()
   WHERE player_id = v_invite.player_id AND tournament_id = v_invite.tournament_id
     AND status = 'pending' AND id <> p_invite_id;
END; $$;
GRANT EXECUTE ON FUNCTION public.accept_team_invite(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.decline_team_invite(p_invite_id uuid, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_invite record;
BEGIN
  SELECT * INTO v_invite FROM public.team_invites WHERE id = p_invite_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite not found'; END IF;
  IF v_invite.player_id <> auth.uid() THEN RAISE EXCEPTION 'Not your invite'; END IF;
  UPDATE public.team_invites SET status = 'declined', responded_at = now(),
    message = COALESCE(p_reason, message) WHERE id = p_invite_id;
END; $$;
GRANT EXECUTE ON FUNCTION public.decline_team_invite(uuid, text) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.player_sport_profiles;
ALTER PUBLICATION supabase_realtime ADD TABLE public.team_invites;
ALTER PUBLICATION supabase_realtime ADD TABLE public.match_rsvps;
ALTER PUBLICATION supabase_realtime ADD TABLE public.player_endorsements;
ALTER TABLE public.player_sport_profiles REPLICA IDENTITY FULL;
ALTER TABLE public.team_invites REPLICA IDENTITY FULL;
ALTER TABLE public.match_rsvps REPLICA IDENTITY FULL;
