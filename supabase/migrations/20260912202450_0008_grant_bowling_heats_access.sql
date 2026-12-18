GRANT SELECT ON public.bowling_heats TO authenticated;
GRANT SELECT ON public.bowling_heat_entries TO authenticated;
GRANT ALL ON public.bowling_heats TO service_role;
GRANT ALL ON public.bowling_heat_entries TO service_role;
