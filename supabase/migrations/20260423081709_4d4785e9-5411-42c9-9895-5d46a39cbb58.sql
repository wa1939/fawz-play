
-- Group-only flag on schedule items
ALTER TABLE public.schedule_items
ADD COLUMN IF NOT EXISTS group_only boolean NOT NULL DEFAULT false;

-- Rating target type enum
DO $$ BEGIN
  CREATE TYPE public.rating_target_type AS ENUM (
    'schedule_item',
    'restaurant',
    'tournament',
    'arrival',
    'departure',
    'transfer_to_venue',
    'return_transfer',
    'overall'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Ratings table
CREATE TABLE IF NOT EXISTS public.ratings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  target_type public.rating_target_type NOT NULL,
  target_id uuid NULL,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Unique per user/target (target_id may be null for global types like 'overall')
CREATE UNIQUE INDEX IF NOT EXISTS ratings_unique_per_user_target
  ON public.ratings (user_id, target_type, COALESCE(target_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS ratings_target_idx ON public.ratings (target_type, target_id);

ALTER TABLE public.ratings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own ratings"
  ON public.ratings FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Admins view all ratings"
  ON public.ratings FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users insert own ratings"
  ON public.ratings FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own ratings"
  ON public.ratings FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own ratings"
  ON public.ratings FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Admins manage ratings"
  ON public.ratings FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER ratings_updated_at
  BEFORE UPDATE ON public.ratings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
