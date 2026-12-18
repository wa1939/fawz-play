CREATE OR REPLACE FUNCTION public.finalize_password_change(
  p_user_id uuid,
  p_cycle_id uuid DEFAULT NULL::uuid,
  p_completion_id uuid DEFAULT NULL::uuid,
  p_completion_key text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_user_id IS NULL THEN RETURN FALSE; END IF;
  SELECT * INTO v_profile FROM public.profiles profile WHERE profile.id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  IF v_profile.must_change_password THEN
    IF p_cycle_id IS NULL OR p_completion_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.password_change_requirements requirement
          WHERE requirement.user_id=p_user_id AND requirement.cycle_id=p_cycle_id
            AND requirement.status='completing' AND requirement.completion_key=p_completion_key)
    THEN RETURN FALSE; END IF;
  ELSIF p_cycle_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.password_change_requirements requirement
      WHERE requirement.user_id=p_user_id AND requirement.cycle_id=p_cycle_id
        AND requirement.status='completed' AND requirement.completion_key=p_completion_key)
    THEN RETURN TRUE; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.password_change_requirements requirement
      WHERE requirement.user_id=p_user_id AND requirement.cycle_id=p_cycle_id
        AND requirement.status='completing' AND requirement.completion_key=p_completion_key)
    THEN RETURN FALSE; END IF;
  END IF;

  IF v_profile.activated_at IS NULL AND NOT (
    EXISTS (
      SELECT 1 FROM public.invited_guests athlete
      WHERE lower(trim(athlete.email)) = lower(trim(v_profile.email))
        AND athlete.gender IN ('male','female')
        AND athlete.gender = v_profile.gender
    )
    OR EXISTS (
      SELECT 1 FROM public.signup_allowed_domains allowed
      WHERE lower(trim(allowed.domain)) = lower(split_part(trim(v_profile.email), '@', 2))
    )
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_ACTIVATION_NOT_ROSTERED' USING ERRCODE='42501';
  END IF;

  UPDATE public.profiles SET must_change_password=FALSE, activated_at=coalesce(activated_at, clock_timestamp())
   WHERE id=p_user_id;
  UPDATE public.password_change_requirements requirement
  SET status = CASE WHEN requirement.cycle_id=p_cycle_id THEN 'completed' ELSE 'cancelled' END,
      completion_id = CASE WHEN requirement.cycle_id=p_cycle_id THEN p_completion_id ELSE requirement.completion_id END,
      completion_lease_until=NULL, updated_at=clock_timestamp(), completed_at=clock_timestamp()
  WHERE requirement.user_id=p_user_id
    AND requirement.status IN ('legacy','updating','ready','completing');
  RETURN TRUE;
END; $$;

UPDATE public.password_change_requirements
SET status='ready', completion_id=NULL, completion_key=NULL, completion_lease_until=NULL, updated_at=clock_timestamp()
WHERE status='completing';
