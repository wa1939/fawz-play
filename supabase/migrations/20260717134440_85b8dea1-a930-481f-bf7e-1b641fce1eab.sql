
-- C1: Restrict invited_guests roster from being read by all authenticated users. Only admins may read the raw table (which contains email + phone + flight group).
DROP POLICY IF EXISTS "Authenticated can read roster" ON public.invited_guests;

-- Expose a minimal directory view (no email, no phone) for the "pending peers" UI.
CREATE OR REPLACE VIEW public.roster_directory
WITH (security_invoker = on) AS
SELECT full_name_ar, full_name_en, athlete_number
FROM public.invited_guests
WHERE athlete_number IS NOT NULL;

GRANT SELECT ON public.roster_directory TO authenticated;

-- C2: Remove the broad "peers can read every profile column" policy. Peer reads must go through public.profiles_public (which only exposes id, name, avatar, kunya). Self-read and admin-read policies already exist and remain in place.
DROP POLICY IF EXISTS "profiles_peer_basic_read" ON public.profiles;

-- H1: Pin search_path on the invited_guests updated_at trigger function.
CREATE OR REPLACE FUNCTION public.set_invited_guests_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
