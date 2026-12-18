
REVOKE EXECUTE ON FUNCTION public.generate_football_pot_draw(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.compute_league_standings(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.generate_football_playoffs(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.generate_group_stage(uuid, int) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.compute_group_standings(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_roster_lock(uuid, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.generate_football_pot_draw(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.compute_league_standings(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_football_playoffs(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_group_stage(uuid, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.compute_group_standings(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_roster_lock(uuid, boolean) TO authenticated;
