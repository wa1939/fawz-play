import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAdminTournamentWorkspace } from "@/features/tournament/api/registrationQueries";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { TournamentError, type TournamentErrorCode } from "@/features/tournament/api/errors";

const terminalReadErrors = new Set<TournamentErrorCode>(["FORBIDDEN", "NOT_FOUND", "UNAUTHENTICATED"]);

export function useAdminMatchWorkspace(tournamentId: string) {
  return useQuery({
    queryKey: tournamentKeys.adminWorkspace(tournamentId),
    queryFn: () => fetchAdminTournamentWorkspace(supabase, tournamentId),
    enabled: Boolean(tournamentId),
    retry: (attempt, error) => !(error instanceof TournamentError && terminalReadErrors.has(error.code)) && attempt < 2,
    staleTime: 10_000,
  });
}
