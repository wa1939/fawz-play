
CREATE OR REPLACE FUNCTION public.admin_list_roster()
RETURNS TABLE (
  id uuid,
  email text,
  full_name_ar text,
  full_name_en text,
  gender text,
  athlete_number text,
  phone text,
  activated_at timestamptz,
  updated_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(p.id, ig.id)                                     AS id,
    lower(COALESCE(p.email, ig.email))                        AS email,
    COALESCE(p.full_name_ar, ig.full_name_ar)                 AS full_name_ar,
    COALESCE(p.full_name_en, ig.full_name_en)                 AS full_name_en,
    COALESCE(p.gender, ig.gender)::text                       AS gender,
    COALESCE(p.athlete_number, ig.athlete_number)           AS athlete_number,
    COALESCE(p.phone, ig.phone)                               AS phone,
    p.activated_at                                            AS activated_at,
    p.updated_at                                              AS updated_at,
    COALESCE(p.created_at, ig.created_at)                     AS created_at
  FROM public.invited_guests ig
  FULL OUTER JOIN public.profiles p
    ON lower(p.email) = lower(ig.email)
  ORDER BY (p.activated_at IS NOT NULL) DESC,
           COALESCE(p.created_at, ig.created_at) DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_roster() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_roster() TO authenticated, service_role;
