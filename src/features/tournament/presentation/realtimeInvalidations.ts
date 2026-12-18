import { tournamentKeys } from "../api/queryKeys";

export type RealtimeScope = { tournamentId?: string; matchId?: string; groupId?: string };
export type TournamentQueryKey = readonly unknown[];

export function realtimeInvalidations(table: string, scope: RealtimeScope): TournamentQueryKey[] {
  const { tournamentId: tid, matchId: mid, groupId: gid } = scope;
  const tournament = tid ? [tournamentKeys.tournament(tid)] : [tournamentKeys.root];
  const rosterConsumers = tid ? [
    tournamentKeys.roster(tid),
    tournamentKeys.teams(tid),
    tournamentKeys.registration(tid),
    tournamentKeys.footballRosterCandidates(tid, "", null),
    ["tournaments", tid, "football-roster-candidates"] as const,
    tournamentKeys.readiness(tid),
    tournamentKeys.freeAgents(tid),
    tournamentKeys.adminWorkspace(tid),
  ] : [];
  switch (table) {
    case "tournament_matches": return [tournamentKeys.matchFeed, ...(mid ? [tournamentKeys.match(mid), tournamentKeys.events(mid), tournamentKeys.lineups(mid)] : []), ...(tid ? [tournamentKeys.matches(tid), tournamentKeys.standings(tid), tournamentKeys.adminWorkspace(tid)] : [])];
    case "match_events": return mid ? [tournamentKeys.events(mid), tournamentKeys.match(mid)] : [tournamentKeys.matchFeed];
    case "match_lineup_publications":
    case "match_lineups": return mid ? [tournamentKeys.lineups(mid), tournamentKeys.match(mid)] : [];
    case "tournament_participants": return tid ? [tournamentKeys.participants(tid), ...rosterConsumers] : [];
    // Reservations contain pre-activation athlete data and are intentionally
    // not published. Every reservation transition emits a safe team change.
    case "tournament_roster_reservations": return [];
    case "tournament_teams": return tid ? [tournamentKeys.matches(tid), tournamentKeys.standings(tid), ...rosterConsumers] : [];
    case "team_invites": return tid ? [tournamentKeys.invites(tid), tournamentKeys.registration(tid), tournamentKeys.freeAgents(tid), tournamentKeys.adminWorkspace(tid)] : [];
    case "tournaments": return [...tournament, tournamentKeys.tournaments(), ...(tid ? [tournamentKeys.registration(tid), tournamentKeys.adminWorkspace(tid)] : [])];
    case "tournament_groups": return tid ? [tournamentKeys.tournament(tid), tournamentKeys.standings(tid, gid), tournamentKeys.matches(tid), tournamentKeys.adminWorkspace(tid)] : [];
    case "fixture_draws": return tid ? [tournamentKeys.tournament(tid), tournamentKeys.matches(tid), tournamentKeys.fixtureDraws(tid), tournamentKeys.adminWorkspace(tid)] : [];
    case "tournament_rankings":
    case "tournament_tiebreak_resolutions": return tid ? [tournamentKeys.tournament(tid), tournamentKeys.standings(tid, gid), tournamentKeys.adminWorkspace(tid)] : [];
    case "tournament_awards": return tid ? [tournamentKeys.tournament(tid), tournamentKeys.awards(tid)] : [];
    case "match_attendance":
    case "match_attendance_counters": return mid ? [tournamentKeys.attendance(mid)] : [];
    default: return [];
  }
}
