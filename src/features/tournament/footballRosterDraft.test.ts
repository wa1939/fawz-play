import { describe, expect, it } from "vitest";
import {
  remainingFootballSlots,
  validateFootballRosterDraft,
  type FootballRosterDraft,
  type FootballRosterSelection,
} from "./footballRosterDraft";

const athleteId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

function selectionsFor(creatorRole: FootballRosterDraft["creatorRole"]): FootballRosterSelection[] {
  const playerCount = creatorRole === "player" ? 13 : 14;
  const selections: FootballRosterSelection[] = Array.from({ length: playerCount }, (_, index) => ({
    athleteId: athleteId(index + 1),
    role: "player",
    position: index === 0 ? "GK" : "CM",
  }));
  let nextAthlete = playerCount + 1;
  if (creatorRole !== "coach") selections.push({ athleteId: athleteId(nextAthlete++), role: "coach", position: null });
  if (creatorRole !== "manager") selections.push({ athleteId: athleteId(nextAthlete), role: "manager", position: null });
  return selections;
}

function validDraft(creatorRole: FootballRosterDraft["creatorRole"] = "manager"): FootballRosterDraft {
  return {
    teamName: "Titans XI",
    creatorRole,
    creatorPosition: creatorRole === "player" ? "ST" : null,
    selections: selectionsFor(creatorRole),
  };
}

describe("Football roster draft", () => {
  it("adjusts the remaining exact 14/1/1 places for the creator role", () => {
    expect(remainingFootballSlots("player")).toEqual({ players: 13, coaches: 1, managers: 1 });
    expect(remainingFootballSlots("coach")).toEqual({ players: 14, coaches: 0, managers: 1 });
    expect(remainingFootballSlots("manager")).toEqual({ players: 14, coaches: 1, managers: 0 });
  });

  it.each(["player", "coach", "manager"] as const)("accepts a complete %s-creator roster", (creatorRole) => {
    expect(validateFootballRosterDraft(validDraft(creatorRole))).toEqual({ valid: true, errors: [] });
  });

  it("requires the team name", () => {
    expect(validateFootballRosterDraft({ ...validDraft(), teamName: "  " }).errors).toContain("TEAM_NAME_REQUIRED");
  });

  it("requires a creator position only when the creator is a player", () => {
    expect(validateFootballRosterDraft({ ...validDraft("player"), creatorPosition: null }).errors)
      .toContain("CREATOR_POSITION_REQUIRED");
    expect(validateFootballRosterDraft({ ...validDraft("coach"), creatorPosition: "GK" }).errors)
      .toContain("STAFF_POSITION_FORBIDDEN");
  });

  it("requires exactly fifteen unique athlete selections", () => {
    const missing = validDraft();
    missing.selections = missing.selections.slice(0, -1);
    expect(validateFootballRosterDraft(missing).errors).toContain("FOOTBALL_ROSTER_COMPOSITION");

    const duplicate = validDraft();
    duplicate.selections[1] = { ...duplicate.selections[1], athleteId: duplicate.selections[0].athleteId };
    expect(validateFootballRosterDraft(duplicate).errors).toContain("DUPLICATE_ATHLETE");
  });

  it("requires a canonical position on each player selection", () => {
    const missing = validDraft();
    missing.selections[0] = { ...missing.selections[0], position: null };
    expect(validateFootballRosterDraft(missing).errors).toContain("PLAYER_POSITION_REQUIRED");

    const invalid = validDraft();
    invalid.selections[0] = { ...invalid.selections[0], position: "SW" as never };
    expect(validateFootballRosterDraft(invalid).errors).toContain("PLAYER_POSITION_REQUIRED");
  });

  it("forbids positions on staff selections", () => {
    const draft = validDraft();
    const coachIndex = draft.selections.findIndex(({ role }) => role === "coach");
    draft.selections[coachIndex] = { ...draft.selections[coachIndex], position: "CM" };
    expect(validateFootballRosterDraft(draft).errors).toContain("STAFF_POSITION_FORBIDDEN");
  });

  it("requires exact role counts after including the creator", () => {
    const draft = validDraft();
    draft.selections[0] = { ...draft.selections[0], role: "coach", position: null };
    expect(validateFootballRosterDraft(draft).errors).toContain("FOOTBALL_ROSTER_COMPOSITION");
  });

  it("requires at least one goalkeeper across creator and selected players", () => {
    const manager = validDraft("manager");
    manager.selections = manager.selections.map((selection) =>
      selection.role === "player" ? { ...selection, position: "CM" } : selection,
    );
    expect(validateFootballRosterDraft(manager).errors).toContain("GOALKEEPER_REQUIRED");

    const player = validDraft("player");
    player.creatorPosition = "GK";
    player.selections = player.selections.map((selection) =>
      selection.role === "player" ? { ...selection, position: "CM" } : selection,
    );
    expect(validateFootballRosterDraft(player)).toEqual({ valid: true, errors: [] });
  });
});
