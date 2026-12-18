export const DEFAULT_FOOTBALL_ROSTER_CANDIDATE_PAGE_SIZE = 20;

export function normalizeFootballRosterCandidatePageSize(pageSize?: number): number {
  const integer = pageSize !== undefined && Number.isFinite(pageSize)
    ? Math.trunc(pageSize)
    : DEFAULT_FOOTBALL_ROSTER_CANDIDATE_PAGE_SIZE;
  return Math.min(Math.max(integer, 1), 50);
}

export const tournamentKeys = {
  root: ["tournaments"] as const,
  tournaments: (filters?: unknown) => ["tournaments", "list", filters ?? null] as const,
  matchFeed: ["matches", "feed"] as const,
  tournament: (tournamentId: string) => ["tournaments", tournamentId] as const,
  matches: (tournamentId: string) => ["tournaments", tournamentId, "matches"] as const,
  match: (id: string) => ["matches", id] as const,
  events: (id: string) => ["matches", id, "events"] as const,
  lineups: (id: string) => ["matches", id, "lineups"] as const,
  standings: (tournamentId: string, groupId?: string) => ["tournaments", tournamentId, "standings", groupId ?? null] as const,
  fixtureDraws: (tournamentId: string) => ["tournaments", tournamentId, "fixture-draws"] as const,
  teams: (tournamentId: string) => ["tournaments", tournamentId, "teams"] as const,
  participants: (tournamentId: string) => ["tournaments", tournamentId, "participants"] as const,
  registration: (tournamentId: string) => ["tournaments", tournamentId, "registration"] as const,
  roster: (tournamentId: string) => ["tournaments", tournamentId, "roster"] as const,
  footballRosterCandidates: (tournamentId: string, search: string, afterAthleteId: string | null, pageSize?: number) =>
    ["tournaments", tournamentId, "football-roster-candidates", search, afterAthleteId, normalizeFootballRosterCandidatePageSize(pageSize)] as const,
  readiness: (tournamentId: string) => ["tournaments", tournamentId, "readiness"] as const,
  freeAgents: (tournamentId: string, filters?: unknown) => ["tournaments", tournamentId, "free-agents", filters ?? null] as const,
  invites: (tournamentId: string) => ["tournaments", tournamentId, "invites"] as const,
  attendance: (matchId: string) => ["matches", matchId, "attendance"] as const,
  awards: (tournamentId: string) => ["tournaments", tournamentId, "awards"] as const,
  adminWorkspace: (tournamentId: string) => ["tournaments", tournamentId, "admin-workspace"] as const,
};
