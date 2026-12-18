import {
  FOOTBALL_POSITION_CODES,
  type FootballPositionCode,
} from "@/lib/positions";

export type FootballRosterRole = "player" | "coach" | "manager";
export type FootballPosition = FootballPositionCode;

export type FootballRosterSelection = {
  athleteId: string;
  role: FootballRosterRole;
  position: FootballPosition | null;
};

export type FootballRosterDraft = {
  teamName: string;
  creatorRole: FootballRosterRole;
  creatorPosition: FootballPosition | null;
  selections: FootballRosterSelection[];
};

export type FootballRosterDraftError =
  | "TEAM_NAME_REQUIRED"
  | "CREATOR_POSITION_REQUIRED"
  | "DUPLICATE_ATHLETE"
  | "PLAYER_POSITION_REQUIRED"
  | "STAFF_POSITION_FORBIDDEN"
  | "FOOTBALL_ROSTER_COMPOSITION"
  | "GOALKEEPER_REQUIRED";

const footballPositions = new Set<string>(FOOTBALL_POSITION_CODES);

export function remainingFootballSlots(role: FootballRosterRole) {
  return {
    players: role === "player" ? 13 : 14,
    coaches: role === "coach" ? 0 : 1,
    managers: role === "manager" ? 0 : 1,
  };
}

export function validateFootballRosterDraft(
  draft: FootballRosterDraft,
): { valid: boolean; errors: FootballRosterDraftError[] } {
  const errors = new Set<FootballRosterDraftError>();

  if (!draft.teamName.trim()) errors.add("TEAM_NAME_REQUIRED");

  if (draft.creatorRole === "player") {
    if (!draft.creatorPosition || !footballPositions.has(draft.creatorPosition)) {
      errors.add("CREATOR_POSITION_REQUIRED");
    }
  } else if (draft.creatorPosition !== null) {
    errors.add("STAFF_POSITION_FORBIDDEN");
  }

  const athleteIds = draft.selections.map(({ athleteId }) => athleteId);
  if (new Set(athleteIds).size !== athleteIds.length) errors.add("DUPLICATE_ATHLETE");

  for (const selection of draft.selections) {
    if (selection.role === "player") {
      if (!selection.position || !footballPositions.has(selection.position)) {
        errors.add("PLAYER_POSITION_REQUIRED");
      }
    } else if (selection.position !== null) {
      errors.add("STAFF_POSITION_FORBIDDEN");
    }
  }

  const counts = draft.selections.reduce(
    (current, { role }) => ({ ...current, [role]: current[role] + 1 }),
    { player: 0, coach: 0, manager: 0 },
  );
  counts[draft.creatorRole] += 1;
  if (
    draft.selections.length !== 15
    || counts.player !== 14
    || counts.coach !== 1
    || counts.manager !== 1
  ) {
    errors.add("FOOTBALL_ROSTER_COMPOSITION");
  }

  const hasGoalkeeper = (draft.creatorRole === "player" && draft.creatorPosition === "GK")
    || draft.selections.some(({ role, position }) => role === "player" && position === "GK");
  if (!hasGoalkeeper) errors.add("GOALKEEPER_REQUIRED");

  return { valid: errors.size === 0, errors: [...errors] };
}
