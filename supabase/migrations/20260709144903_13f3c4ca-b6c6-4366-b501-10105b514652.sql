
-- =========================================================================
-- 1) profiles: column-level protection for email / phone / registration_group
-- =========================================================================

-- Drop the overpermissive policy that exposed every column to every signed-in user.
DROP POLICY IF EXISTS "Authenticated users can view basic profiles" ON public.profiles;
DROP POLICY IF EXISTS "Authenticated can read profile rows for peer view" ON public.profiles;

-- Keep a broad row policy but rely on column grants to gate sensitive fields.
DROP POLICY IF EXISTS "profiles_peer_basic_read" ON public.profiles;
CREATE POLICY "profiles_peer_basic_read"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

-- Own-row & admin full access (in case earlier migrations dropped these).
DROP POLICY IF EXISTS "profiles_self_read" ON public.profiles;
CREATE POLICY "profiles_self_read"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "profiles_admin_read" ON public.profiles;
CREATE POLICY "profiles_admin_read"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Column-level grants: authenticated can only read non-sensitive columns.
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (
  id, kunya, full_name_ar, full_name_en, avatar_url,
  invited_at, activated_at, project_start_date,
  created_at, updated_at
) ON public.profiles TO authenticated;
-- email, phone, registration_group are intentionally NOT granted to authenticated.
GRANT ALL ON public.profiles TO service_role;

-- Secure accessors that return the sensitive columns only to the owner or an admin.
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.profiles WHERE id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_profiles()
RETURNS SETOF public.profiles
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  RETURN QUERY SELECT * FROM public.profiles ORDER BY created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_profiles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_profiles() TO authenticated;

-- =========================================================================
-- 2) profiles_public view: switch to SECURITY INVOKER
-- =========================================================================
DROP VIEW IF EXISTS public.profiles_public;
CREATE VIEW public.profiles_public
WITH (security_invoker = on) AS
SELECT id, full_name_en, full_name_ar, avatar_url, kunya
FROM public.profiles;
GRANT SELECT ON public.profiles_public TO authenticated;

-- =========================================================================
-- 3) Function search_path hardening
-- =========================================================================
ALTER FUNCTION public._next_pow2(integer) SET search_path = public;

-- =========================================================================
-- 4) Lock internal / trigger / cron functions away from anon & authenticated
-- =========================================================================
DO $$
DECLARE
  fn text;
  internal_fns text[] := ARRAY[
    'public.handle_new_user()',
    'public.handle_user_activation()',
    'public.trigger_send_push_notification()',
    'public.advance_match_winner()',
    'public.advance_football_play_in()',
    'public.finalize_tournament_on_final()',
    'public.update_updated_at_column()',
    'public.email_queue_wake()',
    'public.email_queue_dispatch()',
    'public.enqueue_email(text, jsonb)',
    'public.delete_email(text, bigint)',
    'public.move_to_dlq(text, text, bigint, jsonb)',
    'public.read_email_batch(text, integer, integer)',
    'public._next_pow2(integer)'
  ];
BEGIN
  FOREACH fn IN ARRAY internal_fns LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXCEPTION WHEN undefined_function THEN
      NULL;
    END;
  END LOOP;
END $$;

-- Admin-only RPCs: keep executable (they self-check has_role) but drop anon.
DO $$
DECLARE
  fn text;
  admin_fns text[] := ARRAY[
    'public.set_roster_lock(uuid, boolean)',
    'public.generate_football_pot_draw(uuid)',
    'public.generate_football_playoffs(uuid)',
    'public.generate_group_stage(uuid, integer)',
    'public.generate_full_bracket(uuid)',
    'public.assign_free_agents_to_teams(uuid)',
    'public.add_latecomers_to_bracket(uuid)',
    'public.admin_list_profiles()'
  ];
BEGIN
  FOREACH fn IN ARRAY admin_fns LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    EXCEPTION WHEN undefined_function THEN
      NULL;
    END;
  END LOOP;
END $$;

-- User-callable RPCs: revoke from anon, keep for authenticated.
DO $$
DECLARE
  fn text;
  user_fns text[] := ARRAY[
    'public.accept_team_invite(uuid)',
    'public.decline_team_invite(uuid, text)',
    'public.create_team_with_roster(uuid, text, text, text, jsonb)',
    'public.create_team_with_members(uuid, text, uuid[])',
    'public.compute_league_standings(uuid)',
    'public.compute_group_standings(uuid, uuid)',
    'public.get_my_profile()',
    'public.has_role(uuid, app_role)'
  ];
BEGIN
  FOREACH fn IN ARRAY user_fns LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    EXCEPTION WHEN undefined_function THEN
      NULL;
    END;
  END LOOP;
END $$;

-- =========================================================================
-- 5) team-crests: enforce ownership on INSERT
-- =========================================================================
DROP POLICY IF EXISTS "team-crests insert auth" ON storage.objects;
CREATE POLICY "team-crests insert own team"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'team-crests'
    AND (
      public.has_role(auth.uid(), 'admin'::app_role)
      OR EXISTS (
        SELECT 1 FROM public.tournament_teams tt
        WHERE tt.captain_user_id = auth.uid()
          AND tt.id::text = split_part(name, '/', 1)
      )
    )
  );

-- Tighten UPDATE / DELETE the same way (was owner-only by uploader; add captain path).
DROP POLICY IF EXISTS "team-crests update own" ON storage.objects;
CREATE POLICY "team-crests update own team"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'team-crests'
    AND (
      owner = auth.uid()
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR EXISTS (
        SELECT 1 FROM public.tournament_teams tt
        WHERE tt.captain_user_id = auth.uid()
          AND tt.id::text = split_part(name, '/', 1)
      )
    )
  );

DROP POLICY IF EXISTS "team-crests delete own" ON storage.objects;
CREATE POLICY "team-crests delete own team"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'team-crests'
    AND (
      owner = auth.uid()
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR EXISTS (
        SELECT 1 FROM public.tournament_teams tt
        WHERE tt.captain_user_id = auth.uid()
          AND tt.id::text = split_part(name, '/', 1)
      )
    )
  );
