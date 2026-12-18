
DROP POLICY "Users can create teams" ON public.tournament_teams;

CREATE POLICY "Users can create teams for their tournaments" ON public.tournament_teams
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.tournament_participants
    WHERE tournament_participants.tournament_id = tournament_teams.tournament_id
    AND tournament_participants.user_id = auth.uid()
  )
);
