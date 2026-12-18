
-- Replace activation logic: only mark activated when the user actually signs in
DROP TRIGGER IF EXISTS on_auth_user_activated ON auth.users;

CREATE OR REPLACE FUNCTION public.handle_user_activation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.last_sign_in_at IS NOT NULL
     AND (OLD.last_sign_in_at IS NULL OR OLD.last_sign_in_at IS DISTINCT FROM NEW.last_sign_in_at) THEN
    UPDATE public.profiles
    SET activated_at = COALESCE(activated_at, NEW.last_sign_in_at)
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_activated
AFTER UPDATE OF last_sign_in_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_user_activation();

-- Reset incorrect backfill: clear activated_at for users who never signed in
UPDATE public.profiles p
SET activated_at = NULL
FROM auth.users u
WHERE u.id = p.id
  AND u.last_sign_in_at IS NULL;

-- Ensure those who actually signed in are marked with their first sign-in time
UPDATE public.profiles p
SET activated_at = u.last_sign_in_at
FROM auth.users u
WHERE u.id = p.id
  AND u.last_sign_in_at IS NOT NULL
  AND p.activated_at IS NULL;
