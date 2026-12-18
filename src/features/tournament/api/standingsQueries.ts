import { standingRowSchema, uuidSchema, type StandingRow } from "./contracts";
import type { RpcClient } from "./commands";
import { toTournamentError } from "./errors";

export async function fetchStandings(
  client: RpcClient,
  tournamentId: string,
  groupId: string | null = null,
): Promise<StandingRow[]> {
  const { data, error } = await client.rpc("get_tournament_standings", {
    p_tournament_id: uuidSchema.parse(tournamentId),
    p_group_id: groupId ? uuidSchema.parse(groupId) : null,
  });
  if (error) throw toTournamentError(error);

  try {
    return standingRowSchema.array().parse(data).map((row) => ({
      tournamentId: row.tournament_id,
      groupId: row.group_id,
      teamId: row.team_id,
      rank: row.rank,
      played: row.played,
      won: row.won,
      drawn: row.drawn,
      lost: row.lost,
      competitionPoints: row.competition_points,
      scored: row.scored,
      conceded: row.conceded,
      difference: row.difference,
      metrics: row.metrics,
      qualificationBand: row.qualification_band,
      tieStatus: row.tie_status,
      tieReason: row.tie_reason,
      standingsRevision: row.standings_revision,
    }));
  } catch {
    throw toTournamentError({ message: "FAWZ_VALIDATION_FAILED" });
  }
}
