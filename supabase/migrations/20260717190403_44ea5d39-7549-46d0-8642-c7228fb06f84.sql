
ALTER TABLE public.invited_guests ADD COLUMN IF NOT EXISTS gender text CHECK (gender IN ('male','female'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS gender text CHECK (gender IN ('male','female'));

DROP VIEW IF EXISTS public.roster_directory;
CREATE VIEW public.roster_directory
WITH (security_invoker = on) AS
SELECT full_name_ar, full_name_en, athlete_number, gender
FROM public.invited_guests
WHERE athlete_number IS NOT NULL;
GRANT SELECT ON public.roster_directory TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  roster public.invited_guests%ROWTYPE;
BEGIN
  SELECT * INTO roster FROM public.invited_guests WHERE lower(email) = lower(NEW.email) LIMIT 1;

  INSERT INTO public.profiles (id, email, full_name_en, full_name_ar, athlete_number, phone, gender)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name_en',''), roster.full_name_en),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name_ar',''), roster.full_name_ar),
    roster.athlete_number,
    roster.phone,
    roster.gender
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name_en    = COALESCE(public.profiles.full_name_en, EXCLUDED.full_name_en),
        full_name_ar    = COALESCE(public.profiles.full_name_ar, EXCLUDED.full_name_ar),
        athlete_number = COALESCE(public.profiles.athlete_number, EXCLUDED.athlete_number),
        phone           = COALESCE(public.profiles.phone, EXCLUDED.phone),
        gender          = COALESCE(public.profiles.gender, EXCLUDED.gender);

  RETURN NEW;
END;
$function$;
