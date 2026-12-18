import { describe, expect, it } from "vitest";
import { tournamentKeys } from "../api/queryKeys";
import { realtimeInvalidations } from "./realtimeInvalidations";

describe("realtimeInvalidations", () => {
  const tid = "11111111-1111-4111-8111-111111111111", mid = "22222222-2222-4222-8222-222222222222";
  it("preserves exact match tuples", () => expect(realtimeInvalidations("tournament_matches", { tournamentId: tid, matchId: mid })).toEqual(expect.arrayContaining([tournamentKeys.match(mid), tournamentKeys.matches(tid), tournamentKeys.standings(tid)])));
  it("maps lineups and attendance to their entity", () => {
    expect(realtimeInvalidations("match_lineups", { matchId: mid })).toEqual([tournamentKeys.lineups(mid), tournamentKeys.match(mid)]);
    expect(realtimeInvalidations("match_attendance", { matchId: mid })).toEqual([tournamentKeys.attendance(mid)]);
  });
  it("maps roster/invite changes to athlete and operator projections", () => expect(realtimeInvalidations("team_invites", { tournamentId: tid })).toEqual(expect.arrayContaining([tournamentKeys.invites(tid), tournamentKeys.registration(tid), tournamentKeys.freeAgents(tid), tournamentKeys.adminWorkspace(tid)])));
  it("invalidates every combined-roster consumer through published participant and team events", () => {
    const expected = [
      tournamentKeys.roster(tid),
      tournamentKeys.teams(tid),
      tournamentKeys.registration(tid),
      tournamentKeys.footballRosterCandidates(tid, "", null),
      tournamentKeys.readiness(tid),
      tournamentKeys.freeAgents(tid),
      tournamentKeys.adminWorkspace(tid),
    ];
    expect(realtimeInvalidations("tournament_participants", { tournamentId: tid })).toEqual(expect.arrayContaining(expected));
    expect(realtimeInvalidations("tournament_teams", { tournamentId: tid })).toEqual(expect.arrayContaining(expected));
    expect(realtimeInvalidations("tournament_roster_reservations", { tournamentId: tid })).toEqual([]);
  });
});
