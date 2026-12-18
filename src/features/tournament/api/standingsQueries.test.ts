import { describe, expect, it, vi } from "vitest";
import { fetchStandings } from "./standingsQueries";

const tournamentId = "11111111-1111-4111-8111-111111111111";
const teamId = "44444444-4444-4444-8444-444444444444";

describe("standings query", () => {
  it("returns server-ranked rows with qualification and tie state", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{
        tournament_id: tournamentId,
        group_id: null,
        team_id: teamId,
        rank: 1,
        played: 5,
        won: 4,
        drawn: 1,
        lost: 0,
        competition_points: 13,
        scored: 12,
        conceded: 3,
        difference: 9,
        metrics: { wins: 4 },
        qualification_band: "direct_quarterfinal",
        tie_status: "resolved",
        tie_reason: null,
        standings_revision: "sha256:standings",
      }],
      error: null,
    });

    const rows = await fetchStandings({ rpc }, tournamentId);
    expect(rows[0]).toMatchObject({ teamId, rank: 1, qualificationBand: "direct_quarterfinal", tieStatus: "resolved" });
    expect(rpc).toHaveBeenCalledWith("get_tournament_standings", {
      p_tournament_id: tournamentId,
      p_group_id: null,
    });
  });

  it("maps a database failure", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "FAWZ_RULES_NOT_CONFIGURED" } });
    await expect(fetchStandings({ rpc }, tournamentId)).rejects.toMatchObject({ code: "RULES_NOT_CONFIGURED" });
  });
});
