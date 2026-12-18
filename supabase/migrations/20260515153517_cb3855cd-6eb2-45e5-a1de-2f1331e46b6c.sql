CREATE POLICY "Authenticated can view all tournament registrations"
ON public.tournament_registrations
FOR SELECT
TO authenticated
USING (true);
