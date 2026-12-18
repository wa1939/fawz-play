-- The athlete standings RPC composes private rule validation and public match
-- data. Run it with the function owner's privileges so authenticated athletes
-- do not need direct EXECUTE on private helpers or broad table grants.
alter function public.get_tournament_standings(uuid, uuid) security definer;
revoke all on function public.get_tournament_standings(uuid, uuid) from public, anon;
grant execute on function public.get_tournament_standings(uuid, uuid) to authenticated;

comment on function public.get_tournament_standings(uuid, uuid)
is 'Athlete-safe canonical standings projection; executes private validation without exposing private helpers.';
