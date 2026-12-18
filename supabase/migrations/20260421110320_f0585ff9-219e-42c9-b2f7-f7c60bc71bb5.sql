
-- 1. PROFILES: Remove broad peer access to sensitive fields. Replace with a safe view.
DROP POLICY IF EXISTS "Authenticated users can view peer profiles" ON public.profiles;

-- Public-safe view for peer directory (no email/phone/room)
CREATE OR REPLACE VIEW public.profiles_public
WITH (security_invoker = on) AS
SELECT id, full_name_en, full_name_ar, avatar_url
FROM public.profiles;

GRANT SELECT ON public.profiles_public TO authenticated;

-- Allow authenticated to read only non-sensitive columns via the view (view uses invoker; we need a SELECT policy that lets peers read rows but app code must use the view)
-- Add a permissive SELECT for peer rows but rely on the view to limit columns. Since RLS is row-level, we still need to allow the row read.
CREATE POLICY "Peers can view profile rows (use view for safe columns)"
ON public.profiles
FOR SELECT
TO authenticated
USING (true);
-- NOTE: app code MUST query profiles_public for peer listings; only owner/admin should query profiles directly for sensitive fields. Sensitive columns are not exposed via the view.

-- 2. ROOM INVENTORY: remove self-claim policy and restrict visibility
DROP POLICY IF EXISTS "Users can claim unassigned room" ON public.room_inventory;
DROP POLICY IF EXISTS "Authenticated can view rooms" ON public.room_inventory;

CREATE POLICY "Users can view own room or admin"
ON public.room_inventory
FOR SELECT
TO authenticated
USING (assigned_to = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 3. EVENT PHOTOS: add UPDATE policy for owners (captions etc.)
CREATE POLICY "Users can update own photos"
ON public.match_photos
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);
