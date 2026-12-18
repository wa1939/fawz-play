
-- 1. Allow authenticated users to see basic profile fields via a view
-- Add a policy so all authenticated users can see peer profiles (limited columns handled in app)
CREATE POLICY "Authenticated users can view peer profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (true);

-- 2. Allow all authenticated users to see all activity statuses (for peer coordination)
CREATE POLICY "Authenticated users can view all activity statuses"
ON public.guest_activity_status
FOR SELECT
TO authenticated
USING (true);
