
-- 1. Add athlete_number to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS athlete_number text;
CREATE INDEX IF NOT EXISTS profiles_athlete_number_idx ON public.profiles (athlete_number) WHERE athlete_number IS NOT NULL;

-- 2. Roster table
CREATE TABLE IF NOT EXISTS public.invited_guests (
  email text PRIMARY KEY,
  full_name_en text,
  full_name_ar text,
  athlete_number text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.invited_guests TO authenticated;
GRANT ALL ON public.invited_guests TO service_role;

ALTER TABLE public.invited_guests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read roster" ON public.invited_guests;
CREATE POLICY "Authenticated can read roster"
  ON public.invited_guests FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage roster" ON public.invited_guests;
CREATE POLICY "Admins manage roster"
  ON public.invited_guests FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE INDEX IF NOT EXISTS invited_guests_name_en_idx ON public.invited_guests (lower(full_name_en));
CREATE INDEX IF NOT EXISTS invited_guests_emp_idx ON public.invited_guests (athlete_number) WHERE athlete_number IS NOT NULL;

-- 3. Enhance handle_new_user to merge roster info by email
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  roster public.invited_guests%ROWTYPE;
BEGIN
  SELECT * INTO roster FROM public.invited_guests WHERE lower(email) = lower(NEW.email) LIMIT 1;

  INSERT INTO public.profiles (id, email, full_name_en, full_name_ar, athlete_number, phone)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name_en',''), roster.full_name_en),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name_ar',''), roster.full_name_ar),
    roster.athlete_number,
    roster.phone
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name_en    = COALESCE(public.profiles.full_name_en, EXCLUDED.full_name_en),
        full_name_ar    = COALESCE(public.profiles.full_name_ar, EXCLUDED.full_name_ar),
        athlete_number = COALESCE(public.profiles.athlete_number, EXCLUDED.athlete_number),
        phone           = COALESCE(public.profiles.phone, EXCLUDED.phone);

  RETURN NEW;
END;
$$;

-- updated_at trigger for invited_guests
CREATE OR REPLACE FUNCTION public.set_invited_guests_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_invited_guests_updated_at ON public.invited_guests;
CREATE TRIGGER trg_invited_guests_updated_at
  BEFORE UPDATE ON public.invited_guests
  FOR EACH ROW EXECUTE FUNCTION public.set_invited_guests_updated_at();
