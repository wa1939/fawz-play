
CREATE OR REPLACE FUNCTION public.mark_password_set()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  UPDATE public.profiles
     SET must_change_password = false,
         activated_at = COALESCE(activated_at, now())
   WHERE id = auth.uid();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_password_set() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_password_set() TO authenticated;
