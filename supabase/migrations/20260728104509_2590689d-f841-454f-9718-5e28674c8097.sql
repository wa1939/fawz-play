GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_sport_profiles TO authenticated;
GRANT ALL ON public.player_sport_profiles TO service_role;
