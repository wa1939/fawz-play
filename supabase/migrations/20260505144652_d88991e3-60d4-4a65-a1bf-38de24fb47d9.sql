
-- Backfill activation timestamp for users who already confirmed their email
UPDATE public.profiles p
SET activated_at = u.email_confirmed_at
FROM auth.users u
WHERE p.id = u.id
  AND p.activated_at IS NULL
  AND u.email_confirmed_at IS NOT NULL;

-- Auto-set activated_at when a user confirms their email going forward
CREATE OR REPLACE FUNCTION public.handle_user_activation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL
     AND (OLD.email_confirmed_at IS NULL OR OLD.email_confirmed_at IS DISTINCT FROM NEW.email_confirmed_at) THEN
    UPDATE public.profiles
    SET activated_at = COALESCE(activated_at, NEW.email_confirmed_at)
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_activated ON auth.users;
CREATE TRIGGER on_auth_user_activated
AFTER UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_user_activation();
