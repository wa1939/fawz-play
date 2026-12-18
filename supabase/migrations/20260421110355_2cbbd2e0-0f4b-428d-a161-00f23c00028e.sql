
-- Recreate view with security invoker
DROP VIEW IF EXISTS public.profiles_public;
CREATE VIEW public.profiles_public
WITH (security_invoker = on) AS
SELECT id, full_name_en, full_name_ar, avatar_url
FROM public.profiles;
GRANT SELECT ON public.profiles_public TO authenticated;

-- Allow row reads for peers but app must use view for safe columns
CREATE POLICY "Authenticated can read profile rows for peer view"
ON public.profiles
FOR SELECT
TO authenticated
USING (true);

-- Make match-photos bucket private
UPDATE storage.buckets SET public = false WHERE id = 'match-photos';
