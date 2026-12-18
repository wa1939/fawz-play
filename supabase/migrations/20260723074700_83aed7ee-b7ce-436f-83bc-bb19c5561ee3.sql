-- Allow authenticated users to read only non-sensitive roster columns
GRANT SELECT (full_name_en, full_name_ar, athlete_number) ON public.invited_guests TO authenticated;

CREATE POLICY "Authenticated can read roster directory"
ON public.invited_guests
FOR SELECT
TO authenticated
USING (true);
