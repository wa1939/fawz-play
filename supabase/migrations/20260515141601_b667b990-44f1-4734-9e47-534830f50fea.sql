CREATE POLICY "Users can update own registration"
ON public.tournament_participants
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);
