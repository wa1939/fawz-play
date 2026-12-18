
ALTER TABLE public.tournament_matches
  ADD CONSTRAINT tournament_matches_participant_a_id_fkey
  FOREIGN KEY (participant_a_id) REFERENCES public.tournament_teams(id) ON DELETE SET NULL;

ALTER TABLE public.tournament_matches
  ADD CONSTRAINT tournament_matches_participant_b_id_fkey
  FOREIGN KEY (participant_b_id) REFERENCES public.tournament_teams(id) ON DELETE SET NULL;
