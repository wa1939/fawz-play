export function requireSingleCreatedMatchId(beforeIds: Iterable<string>, afterIds: Iterable<string>): string {
  const before = new Set(beforeIds);
  const created = [...new Set(afterIds)].filter((id) => !before.has(id));
  if (created.length !== 1) {
    throw new Error(`UI match creation must add exactly one match; observed ${created.length}`);
  }
  return created[0];
}

export function requireOnlyCreatedMatchIds(configuredIds: Iterable<string>, createdIds: Iterable<string>): string[] {
  const configured = [...new Set(configuredIds)];
  const configuredSet = new Set(configured);
  const created = [...new Set(createdIds)];
  const untracked = configured.filter((id) => !created.includes(id));
  if (untracked.length) {
    throw new Error("Cleanup refused: a configured tournament contains an untracked match");
  }
  const missing = created.filter((id) => !configuredSet.has(id));
  if (missing.length) {
    throw new Error("Cleanup refused: a tracked match is missing");
  }
  return configured;
}

export function requireSeededFootballPosition(primary: string | null | undefined, _secondary: string | null | undefined): string {
  const position = primary?.trim();
  if (!position) throw new Error("The captain requires a seeded primary Football position");
  if (!footballPositionCodes.has(position)) {
    throw new Error("The captain requires a canonical Football position supported by the UI");
  }
  return position;
}

export function requireFootballGoalkeeper(primaryPositions: Iterable<string | null | undefined>): string {
  const hasGoalkeeper = [...primaryPositions].some((position) => position?.trim() === "GK");
  if (!hasGoalkeeper) {
    throw new Error("The fourteen Football players require at least one primary GK position");
  }
  return "GK";
}

export function requireOnlyTrackedIds(
  configuredIds: Iterable<string>,
  trackedIds: Iterable<string>,
  label: string,
): string[] {
  const configured = [...new Set(configuredIds)];
  const tracked = [...new Set(trackedIds)];
  const trackedSet = new Set(tracked);
  if (configured.some((id) => !trackedSet.has(id))) {
    throw new Error(`Cleanup refused: found an untracked ${label}`);
  }
  const configuredSet = new Set(configured);
  if (tracked.some((id) => !configuredSet.has(id))) {
    throw new Error(`Cleanup refused: a tracked ${label} is missing`);
  }
  return configured;
}

type InactiveAthleteIdentity = {
  email: string;
  gender: "male";
  displayName: string;
};

type InactiveAthleteRow = InactiveAthleteIdentity & { id: string };

export function requireScopedInactiveAthleteRows(
  rows: Iterable<InactiveAthleteRow>,
  configured: Iterable<InactiveAthleteIdentity>,
  runPrefix: string,
): string[] {
  const expected = new Map(
    [...configured].map((athlete) => [athlete.email.trim().toLowerCase(), athlete]),
  );
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    const configuredAthlete = expected.get(email);
    if (!configuredAthlete
      || !email.startsWith(runPrefix.toLowerCase())
      || !row.displayName.startsWith(runPrefix)
      || row.displayName !== configuredAthlete.displayName
      || row.gender !== "male") {
      throw new Error("Cleanup refused: found an untracked imported athlete");
    }
    if (seen.has(email)) throw new Error("Cleanup refused: duplicate imported athlete identity");
    seen.add(email);
    ids.push(row.id);
  }
  if (seen.size !== expected.size || [...expected.keys()].some((email) => !seen.has(email))) {
    throw new Error("Cleanup refused: a tracked imported athlete is missing");
  }
  return ids;
}

type LifecycleTrackedIds = {
  participantIds: string[];
  reservationIds: string[];
  temporaryUserIds: string[];
  importedAthleteIds: string[];
};

export function requireCleanupAbsent(tracked: LifecycleTrackedIds, remaining: LifecycleTrackedIds): void {
  const checks: Array<[keyof LifecycleTrackedIds, string]> = [
    ["participantIds", "participant"],
    ["reservationIds", "reservation"],
    ["temporaryUserIds", "temporary activation user"],
    ["importedAthleteIds", "imported athlete"],
  ];
  for (const [key, label] of checks) {
    const expected = new Set(tracked[key]);
    if (remaining[key].some((id) => expected.has(id))) {
      throw new Error(`Cleanup left tracked ${label}`);
    }
  }
}
import { POSITIONS } from "../../../src/lib/positions";

const footballPositionCodes = new Set(POSITIONS.football.map((option) => option.code));
