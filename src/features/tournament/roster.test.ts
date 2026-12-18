import { describe, expect, it } from "vitest";
import { countFootballRoster, countRosterRoles, footballRosterComplete, footballRosterReady, footballRosterVacancies } from "./roster";

describe("roster role counts", () => {
  it("counts starters and substitutes as players and staff by exact role", () => {
    expect(countRosterRoles([
      { team_role: "starter" },
      { team_role: "substitute" },
      { team_role: "coach" },
      { team_role: "manager" },
      { team_role: null },
    ])).toEqual({ players: 2, coaches: 1, managers: 1, total: 4 });
  });

  it("marks only a 14-player, one-coach, one-manager Football roster complete", () => {
    expect(footballRosterComplete({ players: 14, coaches: 1, managers: 1, total: 16 })).toBe(true);
    expect(footballRosterComplete({ players: 13, coaches: 1, managers: 1, total: 15 })).toBe(false);
    expect(footballRosterComplete({ players: 14, coaches: 0, managers: 1, total: 15 })).toBe(false);
    expect(footballRosterComplete({ players: 14, coaches: 1, managers: 0, total: 15 })).toBe(false);
  });

  it("counts active members and inactive reservations together", () => {
    expect(countFootballRoster([
      { team_role: "starter", position: "GK", activation_status: "active" },
      { team_role: "substitute", position: "CM", activation_status: "pending" },
      { team_role: "coach", position: null, activation_status: "active" },
      { team_role: "manager", position: null, activation_status: "conflict" },
    ])).toEqual({ players: 2, coaches: 1, managers: 1, total: 4, inactive: 2, goalkeepers: 1 });
  });

  it("reports exact vacancies without negative values", () => {
    expect(footballRosterVacancies({ players: 13, coaches: 0, managers: 1, total: 14, inactive: 2, goalkeepers: 1 }))
      .toEqual({ players: 1, coaches: 1, managers: 0 });
    expect(footballRosterVacancies({ players: 15, coaches: 2, managers: 1, total: 18, inactive: 0, goalkeepers: 1 }))
      .toEqual({ players: 0, coaches: 0, managers: 0 });
  });

  it("requires complete counts and a goalkeeper for readiness", () => {
    expect(footballRosterReady({ players: 14, coaches: 1, managers: 1, total: 16, inactive: 3, goalkeepers: 1 })).toBe(true);
    expect(footballRosterReady({ players: 14, coaches: 1, managers: 1, total: 16, inactive: 0, goalkeepers: 0 })).toBe(false);
  });
});
