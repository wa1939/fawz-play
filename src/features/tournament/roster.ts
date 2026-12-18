export type RosterCounts = {
  players: number;
  coaches: number;
  managers: number;
  total: number;
};

export type FootballRosterCounts = RosterCounts & {
  inactive: number;
  goalkeepers: number;
};

export function countRosterRoles(rows: Array<{ team_role: string | null }>): RosterCounts {
  return rows.reduce<RosterCounts>((counts, row) => {
    if (row.team_role === "starter" || row.team_role === "substitute") counts.players += 1;
    if (row.team_role === "coach") counts.coaches += 1;
    if (row.team_role === "manager") counts.managers += 1;
    counts.total = counts.players + counts.coaches + counts.managers;
    return counts;
  }, { players: 0, coaches: 0, managers: 0, total: 0 });
}

export function footballRosterComplete(counts: RosterCounts): boolean {
  return counts.players === 14 && counts.coaches === 1 && counts.managers === 1;
}

export function countFootballRoster(rows: Array<{
  team_role: string | null;
  position: string | null;
  activation_status: string | null;
}>): FootballRosterCounts {
  const roleCounts = countRosterRoles(rows);
  return {
    ...roleCounts,
    inactive: rows.filter(({ activation_status }) => activation_status !== "active").length,
    goalkeepers: rows.filter(({ team_role, position }) =>
      (team_role === "starter" || team_role === "substitute") && position === "GK",
    ).length,
  };
}

export function footballRosterVacancies(counts: FootballRosterCounts) {
  return {
    players: Math.max(14 - counts.players, 0),
    coaches: Math.max(1 - counts.coaches, 0),
    managers: Math.max(1 - counts.managers, 0),
  };
}

export function footballRosterReady(counts: FootballRosterCounts): boolean {
  return footballRosterComplete(counts) && counts.goalkeepers > 0;
}
