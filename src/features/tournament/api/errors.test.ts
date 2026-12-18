import { describe, expect, it } from "vitest";
import { getTournamentErrorMessage, TournamentError, toTournamentError } from "./errors";

describe("TournamentError", () => {
  it.each([
    ["FAWZ_UNAUTHENTICATED", false],
    ["FAWZ_FORBIDDEN", false],
    ["FAWZ_NOT_FOUND", false],
    ["FAWZ_STALE_VERSION", true],
    ["FAWZ_INVALID_TRANSITION", false],
    ["FAWZ_SCHEDULE_REQUIRED", false],
    ["FAWZ_VENUE_REQUIRED", false],
    ["FAWZ_VALIDATION_FAILED", false],
    ["FAWZ_RULES_NOT_CONFIGURED", false],
    ["FAWZ_LINEUP_LOCKED", false],
    ["FAWZ_DEPENDENT_MATCH_STARTED", false],
    ["FAWZ_FINAL_NOT_READY", false],
    ["FAWZ_TIE_REQUIRES_RESOLUTION", false],
    ["FAWZ_GENDER_REQUIRED", false],
    ["FAWZ_DIVISION_MISMATCH", false],
    ["FAWZ_DIVISION_NOT_SUPPORTED", false],
    ["FAWZ_SPORT_PROFILE_REQUIRED", false],
    ["FAWZ_LINEUP_ROLE_NOT_PLAYING", false],
    ["FAWZ_LINEUP_STARTER_COUNT", false],
    ["FAWZ_TOURNAMENT_CLASSIFICATION_LOCKED", false],
    ["FAWZ_RELEASE_MAINTENANCE", false],
    ["FAWZ_FOOTBALL_ROSTER_INCOMPLETE", false],
    ["FAWZ_FOOTBALL_ROSTER_OVER_CAP", false],
    ["FAWZ_FOOTBALL_GOALKEEPER_REQUIRED", false],
    ["FAWZ_FOOTBALL_POSITION_REQUIRED", false],
    ["FAWZ_FOOTBALL_POSITION_INVALID", false],
    ["FAWZ_DUPLICATE_ATHLETE", false],
    ["FAWZ_ATHLETE_ALREADY_REGISTERED", false],
    ["FAWZ_ATHLETE_ALREADY_RESERVED", false],
    ["FAWZ_OWNER_OR_MANAGER_REQUIRED", false],
    ["FAWZ_ACTIVATION_LINK_CONFLICT", false],
    ["FAWZ_COMPLETE_ROSTER_REQUIRED", false],
    ["FAWZ_CONFLICT", true],
  ])("maps %s safely", (message, retryable) => {
    const error = toTournamentError({ message });
    expect(error).toBeInstanceOf(TournamentError);
    expect(error.code).toBe(message.replace("FAWZ_", ""));
    expect(error.retryable).toBe(retryable);
    expect(error.messageKey).toMatch(/^tournament\.errors\./);
  });

  it("hides unknown backend details", () => {
    const error = toTournamentError({ message: "relation private.secret does not exist" });
    expect(error.code).toBe("UNKNOWN");
    expect(error.message).not.toContain("private.secret");
  });

  it("localizes eligibility failures instead of exposing an internal key", () => {
    const error = toTournamentError({ message: "FAWZ_NOT_ELIGIBLE" });

    expect(getTournamentErrorMessage(error, "ar")).toBe("لا يمكنك التسجيل في هذه البطولة. تحقق من شروط المشاركة.");
    expect(getTournamentErrorMessage(error, "en")).toBe("You can’t register for this tournament. Review the eligibility requirements.");
  });

  it("localizes division eligibility failures", () => {
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_DIVISION_MISMATCH" }), "ar"))
      .toBe("التسجيل متاح في بطولة فئتك فقط.");
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_SPORT_PROFILE_REQUIRED" }), "en"))
      .toBe("Complete your football sport profile before registering.");
  });

  it("localizes lineup and unsupported-division failures without exposing backend details", () => {
    const starterError = toTournamentError({ message: "FAWZ_LINEUP_STARTER_COUNT: received 9 from private.match_lineups" });

    expect(getTournamentErrorMessage(starterError, "en"))
      .toBe("The starting lineup must include the required number of players.");
    expect(getTournamentErrorMessage(starterError, "en")).not.toContain("private.match_lineups");
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_LINEUP_ROLE_NOT_PLAYING" }), "ar"))
      .toBe("لا يمكن إضافة المدرب أو المدير إلى تشكيلة اللاعبين.");
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_DIVISION_NOT_SUPPORTED" }), "en"))
      .toBe("This sport is not available for this division.");
  });

  it("localizes complete Football roster failures in Arabic and English", () => {
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_FOOTBALL_GOALKEEPER_REQUIRED" }), "en"))
      .toBe("Add at least one goalkeeper to the Football roster.");
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_OWNER_OR_MANAGER_REQUIRED" }), "ar"))
      .toBe("هذا الإجراء متاح لمالك الفريق أو المدير النشط فقط.");
    expect(getTournamentErrorMessage(toTournamentError({ message: "FAWZ_ACTIVATION_LINK_CONFLICT" }), "en"))
      .toBe("This athlete’s reserved place needs administrator review.");
  });
});
