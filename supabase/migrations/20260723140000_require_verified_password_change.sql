-- Forced password replacement is completed only by a trusted Edge function
-- that rejects the issued plaintext and reserves one durable issuance cycle
-- before touching Auth. The state machine serializes admin reissue and user
-- completion across the database/Auth boundary.

CREATE TABLE public.password_change_requirements (
  cycle_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key_version TEXT NOT NULL DEFAULT 'hmac-v1',
  completion_id UUID,
  completion_key TEXT,
  completion_lease_until TIMESTAMPTZ,
  auth_attempt_id UUID,
  auth_write_lease_until TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (
    status IN (
      'legacy',
      'updating',
      'ready',
      'completing',
      'completed',
      'cancelled'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX password_change_one_open_cycle_per_user
  ON public.password_change_requirements (user_id)
  WHERE status IN ('updating', 'ready', 'completing');
CREATE INDEX password_change_requirements_user_status
  ON public.password_change_requirements (user_id, status, updated_at DESC);

ALTER TABLE public.password_change_requirements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_change_requirements
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.password_change_requirements TO service_role;

-- Existing forced-change rows have no trustworthy plaintext verifier. They
-- stay fail-closed until an administrator safely reissues a credential.
INSERT INTO public.password_change_requirements (
  cycle_id,
  user_id,
  status
)
SELECT
  gen_random_uuid(),
  profile.id,
  'legacy'
FROM public.profiles profile
WHERE profile.must_change_password;

CREATE OR REPLACE FUNCTION public.begin_temporary_password_change(
  p_user_id UUID,
  p_requested_cycle_id UUID,
  p_requested_attempt_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_requirement public.password_change_requirements%ROWTYPE;
  v_has_open BOOLEAN := FALSE;
BEGIN
  IF p_user_id IS NULL
    OR p_requested_cycle_id IS NULL
    OR p_requested_attempt_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Every transition locks the profile first, giving issuance and completion
  -- one consistent per-account serialization point.
  PERFORM 1
  FROM public.profiles profile
  WHERE profile.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO v_requirement
  FROM public.password_change_requirements requirement
  WHERE requirement.user_id = p_user_id
    AND requirement.status IN ('updating', 'ready', 'completing')
  FOR UPDATE;
  v_has_open := FOUND;

  IF v_has_open THEN
    IF v_requirement.status = 'completing' THEN
      IF v_requirement.completion_lease_until > clock_timestamp() THEN
        RETURN NULL;
      END IF;

      -- A timed-out Auth request is bounded to 30 seconds by the caller. Keep
      -- the reservation for five minutes, then let an administrator recover
      -- an abandoned browser operation by issuing a fresh cycle.
      UPDATE public.password_change_requirements requirement
      SET
        status = 'cancelled',
        updated_at = clock_timestamp(),
        completed_at = clock_timestamp()
      WHERE requirement.cycle_id = v_requirement.cycle_id
        AND requirement.status = 'completing';
      v_has_open := FALSE;
    END IF;
    IF v_has_open AND v_requirement.status = 'updating' THEN
      IF v_requirement.auth_write_lease_until > clock_timestamp() THEN
        RETURN jsonb_build_object(
          'cycle_id',
          v_requirement.cycle_id,
          'status',
          v_requirement.status,
          'key_version',
          v_requirement.key_version,
          'auth_attempt_id',
          v_requirement.auth_attempt_id,
          'may_attempt',
          FALSE
        );
      END IF;

      UPDATE public.password_change_requirements requirement
      SET
        auth_attempt_id = p_requested_attempt_id,
        auth_write_lease_until = clock_timestamp() + interval '5 minutes',
        updated_at = clock_timestamp()
      WHERE requirement.cycle_id = v_requirement.cycle_id;

      RETURN jsonb_build_object(
        'cycle_id',
        v_requirement.cycle_id,
        'status',
        v_requirement.status,
        'key_version',
        v_requirement.key_version,
        'auth_attempt_id',
        p_requested_attempt_id,
        'may_attempt',
        TRUE
      );
    END IF;
    IF v_has_open THEN
      RETURN jsonb_build_object(
        'cycle_id',
        v_requirement.cycle_id,
        'status',
        v_requirement.status,
        'key_version',
        v_requirement.key_version,
        'may_attempt',
        FALSE
      );
    END IF;
  END IF;

  -- Legacy state cannot be verified, so the first safe issuance replaces it.
  UPDATE public.password_change_requirements requirement
  SET
    status = 'cancelled',
    updated_at = clock_timestamp(),
    completed_at = clock_timestamp()
  WHERE requirement.user_id = p_user_id
    AND requirement.status = 'legacy';

  INSERT INTO public.password_change_requirements (
    cycle_id,
    user_id,
    status,
    auth_attempt_id,
    auth_write_lease_until
  )
  VALUES (
    p_requested_cycle_id,
    p_user_id,
    'updating',
    p_requested_attempt_id,
    clock_timestamp() + interval '5 minutes'
  );

  UPDATE public.profiles
  SET must_change_password = TRUE
  WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'cycle_id',
    p_requested_cycle_id,
    'status',
    'updating',
    'key_version',
    'hmac-v1',
    'auth_attempt_id',
    p_requested_attempt_id,
    'may_attempt',
    TRUE
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.activate_temporary_password_change(
  p_user_id UUID,
  p_cycle_id UUID,
  p_attempt_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL OR p_cycle_id IS NULL OR p_attempt_id IS NULL THEN
    RETURN FALSE;
  END IF;

  PERFORM 1
  FROM public.profiles profile
  WHERE profile.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  UPDATE public.password_change_requirements requirement
  SET
    status = 'ready',
    updated_at = clock_timestamp(),
    auth_write_lease_until = NULL
  WHERE requirement.user_id = p_user_id
    AND requirement.cycle_id = p_cycle_id
    AND requirement.status = 'updating'
    AND requirement.auth_attempt_id = p_attempt_id;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_password_completion(
  p_user_id UUID,
  p_cycle_id UUID,
  p_completion_id UUID,
  p_completion_key TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_requirement public.password_change_requirements%ROWTYPE;
BEGIN
  IF p_user_id IS NULL
    OR p_cycle_id IS NULL
    OR p_completion_id IS NULL
    OR nullif(trim(p_completion_key), '') IS NULL THEN
    RETURN FALSE;
  END IF;

  PERFORM 1
  FROM public.profiles profile
  WHERE profile.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  SELECT *
  INTO v_requirement
  FROM public.password_change_requirements requirement
  WHERE requirement.user_id = p_user_id
    AND requirement.cycle_id = p_cycle_id
    AND requirement.status IN ('ready', 'completing')
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_requirement.status = 'completing' THEN
    IF v_requirement.completion_key <> p_completion_key THEN
      RETURN FALSE;
    END IF;

    -- The candidate HMAC is the durable identity. A reloaded browser may
    -- legitimately lose its random operation id, so let the same candidate
    -- reclaim the reservation without permitting a different password.
    UPDATE public.password_change_requirements requirement
    SET
      completion_id = p_completion_id,
      completion_lease_until = clock_timestamp() + interval '5 minutes',
      updated_at = clock_timestamp()
    WHERE requirement.cycle_id = v_requirement.cycle_id
      AND requirement.status = 'completing'
      AND requirement.completion_key = p_completion_key;
    RETURN FOUND;
  END IF;

  UPDATE public.password_change_requirements requirement
  SET
    status = 'completing',
    completion_id = p_completion_id,
    completion_key = p_completion_key,
    completion_lease_until = clock_timestamp() + interval '5 minutes',
    updated_at = clock_timestamp()
  WHERE requirement.user_id = p_user_id
    AND requirement.cycle_id = p_cycle_id
    AND requirement.status = 'ready';

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.abort_password_completion(
  p_user_id UUID,
  p_cycle_id UUID,
  p_completion_id UUID,
  p_completion_key TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL
    OR p_cycle_id IS NULL
    OR p_completion_id IS NULL
    OR nullif(trim(p_completion_key), '') IS NULL THEN
    RETURN FALSE;
  END IF;

  PERFORM 1
  FROM public.profiles profile
  WHERE profile.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  -- Only the operation that received a definitive Auth rejection can release
  -- its reservation. Network/time-out failures intentionally remain reserved.
  UPDATE public.password_change_requirements requirement
  SET
    status = 'ready',
    completion_id = NULL,
    completion_key = NULL,
    completion_lease_until = NULL,
    updated_at = clock_timestamp()
  WHERE requirement.user_id = p_user_id
    AND requirement.cycle_id = p_cycle_id
    AND requirement.status = 'completing'
    AND requirement.completion_id = p_completion_id
    AND requirement.completion_key = p_completion_key;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_temporary_password_ready(
  p_user_id UUID,
  p_cycle_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL OR p_cycle_id IS NULL THEN
    RETURN FALSE;
  END IF;

  PERFORM 1
  FROM public.profiles profile
  WHERE profile.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.password_change_requirements requirement
    WHERE requirement.user_id = p_user_id
      AND requirement.cycle_id = p_cycle_id
      AND requirement.status = 'ready'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_password_change(
  p_user_id UUID,
  p_cycle_id UUID DEFAULT NULL,
  p_completion_id UUID DEFAULT NULL,
  p_completion_key TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles profile
  WHERE profile.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_profile.must_change_password THEN
    IF p_cycle_id IS NULL
      OR p_completion_id IS NULL
      OR NOT EXISTS (
      SELECT 1
      FROM public.password_change_requirements requirement
      WHERE requirement.user_id = p_user_id
        AND requirement.cycle_id = p_cycle_id
        AND requirement.status = 'completing'
        AND requirement.completion_key = p_completion_key
    ) THEN
      RETURN FALSE;
    END IF;
  ELSIF p_cycle_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.password_change_requirements requirement
      WHERE requirement.user_id = p_user_id
        AND requirement.cycle_id = p_cycle_id
        AND requirement.status = 'completed'
        AND requirement.completion_key = p_completion_key
    ) THEN
      RETURN TRUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.password_change_requirements requirement
      WHERE requirement.user_id = p_user_id
        AND requirement.cycle_id = p_cycle_id
        AND requirement.status = 'completing'
        AND requirement.completion_key = p_completion_key
    ) THEN
      RETURN FALSE;
    END IF;
  END IF;

  IF v_profile.activated_at IS NULL AND (
    v_profile.gender NOT IN ('male', 'female')
    OR NOT EXISTS (
      SELECT 1
      FROM public.invited_guests athlete
      WHERE lower(trim(athlete.email)) = lower(trim(v_profile.email))
        AND athlete.gender IN ('male', 'female')
        AND athlete.gender = v_profile.gender
    )
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_ACTIVATION_NOT_ROSTERED'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET
    must_change_password = FALSE,
    activated_at = coalesce(activated_at, clock_timestamp())
  WHERE id = p_user_id;

  UPDATE public.password_change_requirements requirement
  SET
    status = CASE
      WHEN requirement.cycle_id = p_cycle_id THEN 'completed'
      ELSE 'cancelled'
    END,
    completion_id = CASE
      WHEN requirement.cycle_id = p_cycle_id THEN p_completion_id
      ELSE requirement.completion_id
    END,
    completion_lease_until = NULL,
    updated_at = clock_timestamp(),
    completed_at = clock_timestamp()
  WHERE requirement.user_id = p_user_id
    AND requirement.status IN (
      'legacy',
      'updating',
      'ready',
      'completing'
    );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_temporary_password_change(UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_temporary_password_change(UUID, UUID, UUID)
  TO service_role;
REVOKE ALL ON FUNCTION public.activate_temporary_password_change(UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_temporary_password_change(UUID, UUID, UUID)
  TO service_role;
REVOKE ALL ON FUNCTION public.reserve_password_completion(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_password_completion(UUID, UUID, UUID, TEXT)
  TO service_role;
REVOKE ALL ON FUNCTION public.abort_password_completion(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.abort_password_completion(UUID, UUID, UUID, TEXT)
  TO service_role;
REVOKE ALL ON FUNCTION public.confirm_temporary_password_ready(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_temporary_password_ready(UUID, UUID)
  TO service_role;
REVOKE ALL ON FUNCTION public.finalize_password_change(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_password_change(UUID, UUID, UUID, TEXT)
  TO service_role;

-- Ordinary invite/recovery completion remains compatible. Forced temporary
-- password accounts cannot use this legacy authenticated command.
CREATE OR REPLACE FUNCTION public.mark_password_set()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_encrypted_password TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles profile
  WHERE profile.id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_PROFILE_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  IF v_profile.must_change_password THEN
    RAISE EXCEPTION 'PASSWORD_COMPLETION_REQUIRES_TRUSTED_FLOW'
      USING ERRCODE = '42501';
  END IF;

  SELECT auth_user.encrypted_password
  INTO v_encrypted_password
  FROM auth.users auth_user
  WHERE auth_user.id = v_profile.id;
  IF NOT FOUND OR nullif(v_encrypted_password, '') IS NULL THEN
    RAISE EXCEPTION 'PASSWORD_CHANGE_NOT_VERIFIED'
      USING ERRCODE = '42501';
  END IF;

  IF v_profile.activated_at IS NULL AND (
    v_profile.gender NOT IN ('male', 'female')
    OR NOT EXISTS (
      SELECT 1
      FROM public.invited_guests athlete
      WHERE lower(trim(athlete.email)) = lower(trim(v_profile.email))
        AND athlete.gender IN ('male', 'female')
        AND athlete.gender = v_profile.gender
    )
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_ACTIVATION_NOT_ROSTERED'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET activated_at = coalesce(activated_at, clock_timestamp())
  WHERE id = v_profile.id;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_password_set() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_password_set() TO authenticated;
