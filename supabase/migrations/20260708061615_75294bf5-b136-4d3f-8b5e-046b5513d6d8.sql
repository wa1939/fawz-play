
-- =========================================================
-- 1) NEW: sports catalog
-- =========================================================
CREATE TABLE public.sports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  icon text NOT NULL DEFAULT 'trophy',
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sports TO authenticated, anon;
GRANT ALL ON public.sports TO service_role;
ALTER TABLE public.sports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sports readable by all" ON public.sports FOR SELECT USING (true);
CREATE POLICY "sports admin write" ON public.sports FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 2) Enrich tournaments
-- =========================================================
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS sport_id uuid REFERENCES public.sports(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS name_ar text,
  ADD COLUMN IF NOT EXISTS name_en text,
  ADD COLUMN IF NOT EXISTS description_ar text,
  ADD COLUMN IF NOT EXISTS description_en text,
  ADD COLUMN IF NOT EXISTS rules_ar text,
  ADD COLUMN IF NOT EXISTS rules_en text,
  ADD COLUMN IF NOT EXISTS prizes_ar text,
  ADD COLUMN IF NOT EXISTS prizes_en text,
  ADD COLUMN IF NOT EXISTS starts_on date,
  ADD COLUMN IF NOT EXISTS ends_on date,
  ADD COLUMN IF NOT EXISTS banner_url text;

-- Make schedule_item_id nullable so tournaments no longer depend on schedule
ALTER TABLE public.tournaments ALTER COLUMN schedule_item_id DROP NOT NULL;

-- Open read to authenticated (was likely admin-only or scoped); rewrite policies
DROP POLICY IF EXISTS "Tournaments viewable by all" ON public.tournaments;
DROP POLICY IF EXISTS "Tournaments admin only" ON public.tournaments;
CREATE POLICY "tournaments readable by authenticated" ON public.tournaments FOR SELECT TO authenticated USING (true);
CREATE POLICY "tournaments admin write" ON public.tournaments FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 3) Enrich tournament_matches
-- =========================================================
ALTER TABLE public.tournament_matches
  ADD COLUMN IF NOT EXISTS sport_id uuid REFERENCES public.sports(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS venue text,
  ADD COLUMN IF NOT EXISTS is_live boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS current_period text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

DROP POLICY IF EXISTS "Matches viewable" ON public.tournament_matches;
DROP POLICY IF EXISTS "Matches admin only" ON public.tournament_matches;
CREATE POLICY "matches readable by authenticated" ON public.tournament_matches FOR SELECT TO authenticated USING (true);
CREATE POLICY "matches admin write" ON public.tournament_matches FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 4) Enrich tournament_teams
-- =========================================================
ALTER TABLE public.tournament_teams
  ADD COLUMN IF NOT EXISTS captain_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS crest_url text,
  ADD COLUMN IF NOT EXISTS pot smallint;

DROP POLICY IF EXISTS "Teams viewable" ON public.tournament_teams;
DROP POLICY IF EXISTS "Teams admin only" ON public.tournament_teams;
CREATE POLICY "teams readable by authenticated" ON public.tournament_teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "teams admin write" ON public.tournament_teams FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "captain can update own team" ON public.tournament_teams FOR UPDATE TO authenticated
  USING (captain_user_id = auth.uid())
  WITH CHECK (captain_user_id = auth.uid());

-- =========================================================
-- 5) NEW: match_events
-- =========================================================
CREATE TABLE public.match_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.tournament_matches(id) ON DELETE CASCADE,
  minute int,
  team_id uuid REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.match_events(match_id);
GRANT SELECT ON public.match_events TO authenticated;
GRANT ALL ON public.match_events TO service_role;
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "match_events readable" ON public.match_events FOR SELECT TO authenticated USING (true);
CREATE POLICY "match_events admin write" ON public.match_events FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 6) NEW: match_attendance
-- =========================================================
CREATE TABLE public.match_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.tournament_matches(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  scanned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, team_id, user_id)
);
CREATE INDEX ON public.match_attendance(match_id);
GRANT SELECT, INSERT ON public.match_attendance TO authenticated;
GRANT ALL ON public.match_attendance TO service_role;
ALTER TABLE public.match_attendance ENABLE ROW LEVEL SECURITY;
CREATE POLICY "attendance readable" ON public.match_attendance FOR SELECT TO authenticated USING (true);
CREATE POLICY "attendance admin write" ON public.match_attendance FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "captain can insert own team attendance" ON public.match_attendance FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.tournament_teams t WHERE t.id = team_id AND t.captain_user_id = auth.uid())
  );

-- =========================================================
-- 7) NEW: tournament_awards
-- =========================================================
CREATE TABLE public.tournament_awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  award_type text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  team_id uuid REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
  label_ar text,
  label_en text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.tournament_awards(tournament_id);
GRANT SELECT ON public.tournament_awards TO authenticated;
GRANT ALL ON public.tournament_awards TO service_role;
ALTER TABLE public.tournament_awards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "awards readable" ON public.tournament_awards FOR SELECT TO authenticated USING (true);
CREATE POLICY "awards admin write" ON public.tournament_awards FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 8) NEW: tournament_groups + tournament_group_teams
-- =========================================================
CREATE TABLE public.tournament_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.tournament_groups TO authenticated;
GRANT ALL ON public.tournament_groups TO service_role;
ALTER TABLE public.tournament_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "groups readable" ON public.tournament_groups FOR SELECT TO authenticated USING (true);
CREATE POLICY "groups admin write" ON public.tournament_groups FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.tournament_group_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.tournament_groups(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  UNIQUE(group_id, team_id)
);
GRANT SELECT ON public.tournament_group_teams TO authenticated;
GRANT ALL ON public.tournament_group_teams TO service_role;
ALTER TABLE public.tournament_group_teams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "group_teams readable" ON public.tournament_group_teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "group_teams admin write" ON public.tournament_group_teams FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 9) match_photos → keep, add optional tournament_id tag
-- =========================================================
ALTER TABLE public.match_photos
  ADD COLUMN IF NOT EXISTS tournament_id uuid REFERENCES public.tournaments(id) ON DELETE SET NULL;

-- =========================================================
-- 10) Realtime
-- =========================================================
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_matches;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.match_events;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_teams;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =========================================================
-- 11) Drop unused logistics tables and functions
-- =========================================================
DROP FUNCTION IF EXISTS public.assign_random_room(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.enforce_restaurant_capacity() CASCADE;

DROP TABLE IF EXISTS public.restaurant_reservations CASCADE;
DROP TABLE IF EXISTS public.restaurants CASCADE;
DROP TABLE IF EXISTS public.room_inventory CASCADE;
DROP TABLE IF EXISTS public.travel_documents CASCADE;
DROP TABLE IF EXISTS public.dress_code CASCADE;
DROP TABLE IF EXISTS public.group_hours CASCADE;
DROP TABLE IF EXISTS public.ratings CASCADE;
DROP TABLE IF EXISTS public.guest_activity_status CASCADE;
DROP TABLE IF EXISTS public.attendance_log CASCADE;
DROP TABLE IF EXISTS public.reminder_log CASCADE;
-- schedule_items dropped last (tournaments no longer FK it)
DROP TABLE IF EXISTS public.schedule_items CASCADE;

-- Clean up profile columns that referenced rooms
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS room_number,
  DROP COLUMN IF EXISTS room_zone;
