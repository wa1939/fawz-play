import { describe, expect, it } from "vitest";
import {
  requireCleanupAbsent,
  requireFootballGoalkeeper,
  requireOnlyTrackedIds,
  requireScopedInactiveAthleteRows,
  requireOnlyCreatedMatchIds,
  requireSingleCreatedMatchId,
  requireSeededFootballPosition,
} from "../../tests/e2e/support/mutationLifecycleSafety";

describe("mutation lifecycle match ownership", () => {
  it("captures the only match ID added by one UI creation", () => {
    expect(requireSingleCreatedMatchId(["existing"], ["existing", "created"])).toBe("created");
  });

  it("refuses an ambiguous or missing UI-created match", () => {
    expect(() => requireSingleCreatedMatchId([], [])).toThrowError("exactly one match");
    expect(() => requireSingleCreatedMatchId([], ["first", "second"])).toThrowError("exactly one match");
  });

  it("allows cleanup only when every configured match was captured by this run", () => {
    expect(requireOnlyCreatedMatchIds(["created-a", "created-b"], ["created-a", "created-b"]))
      .toEqual(["created-a", "created-b"]);
    expect(() => requireOnlyCreatedMatchIds(["unknown"], ["created-a"]))
      .toThrowError("untracked match");
    expect(() => requireOnlyCreatedMatchIds([], ["created-a"]))
      .toThrowError("tracked match is missing");
  });
});

describe("mutation lifecycle Football position", () => {
  it("uses the captain's actual canonical seeded primary position", () => {
    expect(requireSeededFootballPosition("  CM ", "GK")).toBe("CM");
  });

  it("rejects a free-form position that the Football UI cannot select", () => {
    expect(() => requireSeededFootballPosition("midfielder", "GK"))
      .toThrowError("canonical Football position");
  });

  it("fails before mutation when the captain has no seeded primary position", () => {
    expect(() => requireSeededFootballPosition(" ", "goalkeeper"))
      .toThrowError("primary Football position");
  });

  it("requires a canonical primary goalkeeper among the fourteen players", () => {
    expect(requireFootballGoalkeeper(["CM", "ST", "GK"])).toBe("GK");
    expect(() => requireFootballGoalkeeper(["CM", "ST", "CB"]))
      .toThrowError("primary GK");
  });
});

describe("mutation lifecycle roster ownership", () => {
  const prefix = "E2E-20260718-A1B2C3-";
  const configuredInactive = [{
    email: "e2e-20260718-a1b2c3-inactive@example.invalid",
    gender: "male" as const,
    displayName: `${prefix}inactive`,
  }];

  it("allows cleanup only for exact tracked reservation and temporary-user IDs", () => {
    expect(requireOnlyTrackedIds(["reservation-a"], ["reservation-a"], "reservation"))
      .toEqual(["reservation-a"]);
    expect(requireOnlyTrackedIds(["user-a"], ["user-a"], "temporary activation user"))
      .toEqual(["user-a"]);
    expect(() => requireOnlyTrackedIds(["reservation-a", "reservation-unknown"], ["reservation-a"], "reservation"))
      .toThrowError("untracked reservation");
    expect(() => requireOnlyTrackedIds([], ["user-a"], "temporary activation user"))
      .toThrowError("tracked temporary activation user is missing");
  });

  it("accepts only exact configured prefixed inactive imported-athlete rows", () => {
    const row = { id: "athlete-a", ...configuredInactive[0] };
    expect(requireScopedInactiveAthleteRows([row], configuredInactive, prefix)).toEqual(["athlete-a"]);
    expect(() => requireScopedInactiveAthleteRows([{ ...row, displayName: "Other athlete" }], configuredInactive, prefix))
      .toThrowError("untracked imported athlete");
    expect(() => requireScopedInactiveAthleteRows([{ ...row, email: "other@example.invalid" }], configuredInactive, prefix))
      .toThrowError("untracked imported athlete");
  });

  it("proves every tracked lifecycle identity is absent after cleanup", () => {
    expect(() => requireCleanupAbsent({
      participantIds: ["participant-a"],
      reservationIds: ["reservation-a"],
      temporaryUserIds: ["user-a"],
      importedAthleteIds: ["athlete-a"],
    }, {
      participantIds: ["participant-a"],
      reservationIds: ["reservation-a"],
      temporaryUserIds: [],
      importedAthleteIds: [],
    })).toThrowError("Cleanup left tracked participant");

    expect(requireCleanupAbsent({
      participantIds: ["participant-a"],
      reservationIds: ["reservation-a"],
      temporaryUserIds: ["user-a"],
      importedAthleteIds: ["athlete-a"],
    }, {
      participantIds: [],
      reservationIds: [],
      temporaryUserIds: [],
      importedAthleteIds: [],
    })).toBeUndefined();
  });
});
