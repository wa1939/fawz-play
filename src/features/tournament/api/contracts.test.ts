import { describe, expect, it } from "vitest";
import {
  matchResultPayloadSchema,
  matchStatusSchema,
  athleteMatchSchema,
  athleteTournamentSchema,
  footballRosterCandidateSchema,
  footballRosterMutationResultSchema,
  freeAgentMarketplaceRowSchema,
  registrationStateSchema,
  sportRegistrationCapabilitySchema,
  tournamentRosterMemberSchema,
  parseIsoTimestamp,
  parseUuid,
} from "./contracts";

describe("tournament API contracts", () => {
  it("accepts only the six canonical match statuses", () => {
    for (const status of ["draft", "scheduled", "live", "completed", "postponed", "cancelled"]) {
      expect(matchStatusSchema.parse(status)).toBe(status);
    }
    expect(() => matchStatusSchema.parse("pending")).toThrow();
  });

  it("strictly validates admin sport registration capabilities", () => {
    const capability = {
      sport_id: "11111111-1111-4111-8111-111111111111",
      sport_key: "football",
      name_ar: "كرة القدم",
      name_en: "Football",
      registration_policy: "team_or_free_agent" as const,
      supports_female: false,
      rules_code: "football_balanced_league_playoffs" as const,
    };

    expect(sportRegistrationCapabilitySchema.parse(capability)).toEqual(capability);
    const { rules_code: _rulesCode, ...missingField } = capability;
    expect(() => sportRegistrationCapabilitySchema.parse(missingField)).toThrow();
    expect(() => sportRegistrationCapabilitySchema.parse({ ...capability, allow_free_agent: true })).toThrow();
  });

  it("strictly validates aggregate results and deciders", () => {
    expect(matchResultPayloadSchema.parse({ schema_version: 1, kind: "aggregate", home: 2, away: 1 })).toEqual({
      schema_version: 1, kind: "aggregate", home: 2, away: 1,
    });
    const decidedResult = matchResultPayloadSchema.parse({
      schema_version: 1, kind: "aggregate", home: 1, away: 1,
      decider: { kind: "penalties", home: 5, away: 4 },
    });
    expect(decidedResult.kind).toBe("aggregate");
    if (decidedResult.kind !== "aggregate") throw new Error("Expected aggregate result");
    expect(decidedResult.decider).toMatchObject({ kind: "penalties" });
    expect(() => matchResultPayloadSchema.parse({ schema_version: 1, kind: "aggregate", home: -1, away: 0 })).toThrow();
    expect(() => matchResultPayloadSchema.parse({ schema_version: 1, kind: "aggregate", home: 1, away: 0, winner_id: "x" })).toThrow();
    expect(() => matchResultPayloadSchema.parse({ schema_version: 1, kind: "aggregate", home: 1, away: 1, decider: { kind: "penalties", home: 4, away: 4 } })).toThrow();
  });

  it("strictly validates set results", () => {
    expect(matchResultPayloadSchema.parse({
      schema_version: 1,
      kind: "sets",
      sets: [{ home: 6, away: 4 }, { home: 7, away: 6, home_tiebreak: 7, away_tiebreak: 5 }],
    }).kind).toBe("sets");
    expect(() => matchResultPayloadSchema.parse({ schema_version: 1, kind: "sets", sets: [] })).toThrow();
    expect(() => matchResultPayloadSchema.parse({ schema_version: 1, kind: "sets", sets: [{ home: 2, away: 2 }] })).toThrow();
  });

  it("parses UUID and ISO network boundaries", () => {
    expect(parseUuid("11111111-1111-4111-8111-111111111111")).toContain("1111");
    expect(parseIsoTimestamp("2026-07-17T12:00:00.000Z")).toBe("2026-07-17T12:00:00.000Z");
    expect(() => parseUuid("not-a-uuid")).toThrow();
    expect(() => parseIsoTimestamp("tomorrow")).toThrow();
  });

  it("accepts a database match whose optional stats payload is null", () => {
    const parsed = athleteMatchSchema.parse({
      id: "11111111-1111-4111-8111-111111111111",
      tournament_id: "22222222-2222-4222-8222-222222222222",
      status: "completed",
      stage: "manual",
      version: 4,
      result_revision: 1,
      result_payload: { schema_version: 1, kind: "aggregate", home: 3, away: 1 },
      scheduled_at: "2026-07-18T15:00:00.000Z",
      venue: "City Sports Hall",
      venue_address: "Riyadh",
      venue_lat: null,
      venue_lng: null,
      notes: null,
      participant_a_id: "33333333-3333-4333-8333-333333333333",
      participant_b_id: "44444444-4444-4444-8444-444444444444",
      winner_id: "33333333-3333-4333-8333-333333333333",
      is_live: false,
      minute: null,
      current_period: null,
      round: 1,
      match_order: 1,
      group_id: null,
      score_a: "3",
      score_b: "1",
      match_stats: null,
    });

    expect(parsed.match_stats).toEqual({});
  });

  it("strips every legacy prize field and unknown field from athlete tournaments", () => {
    const parsed = athleteTournamentSchema.parse({
      id: "11111111-1111-4111-8111-111111111111",
      name_ar: "بطولة اللاعبين",
      name_en: "Athlete Tournament",
      status: "upcoming",
      rules_code: "generic_knockout",
      rules_version: 1,
      version: 0,
      registration_open: true,
      registration_deadline: null,
      roster_locked: false,
      default_venue: null,
      default_venue_address: null,
      default_venue_lat: null,
      default_venue_lng: null,
      starts_on: null,
      ends_on: null,
      description_ar: null,
      description_en: null,
      rules_ar: null,
      rules_en: null,
      max_teams: null,
      team_size: null,
      allow_free_agent: true,
      format: "team",
      gender_division: "female",
      registration_policy: "team_or_free_agent",
      season_year: 2026,
      prizes_ar: "جوائز نقدية",
      prizes_en: "Cash prizes",
      prize_pool_ar: "50000 ريال",
      prize_pool_en: "SAR 50,000",
      prize_1st_ar: "جائزة المركز الأول",
      prize_1st_en: "First-place reward",
      prize_2nd_ar: "جائزة المركز الثاني",
      prize_2nd_en: "Second-place reward",
      prize_3rd_ar: "جائزة المركز الثالث",
      prize_3rd_en: "Third-place reward",
      dangerous_unknown_athlete_field: "must not cross the boundary",
    });

    for (const field of [
      "prizes_ar", "prizes_en", "prize_pool_ar", "prize_pool_en",
      "prize_1st_ar", "prize_1st_en", "prize_2nd_ar", "prize_2nd_en",
      "prize_3rd_ar", "prize_3rd_en", "dangerous_unknown_athlete_field",
    ]) {
      expect(parsed).not.toHaveProperty(field);
    }
  });

  it("requires authoritative division and registration policy contracts", () => {
    const parsed = registrationStateSchema.parse({
      registered: false,
      participant_id: null,
      team_id: null,
      managed_team_id: null,
      mode: null,
      gender_division: "female",
      registration_policy: "team_or_free_agent",
      eligible: true,
      allowed_actions: ["create_team", "join_free_agent", "view_market", "manage_roster"],
      blocking_codes: [],
      primary_blocking_code: null,
    });
    expect(parsed.allowed_actions).toEqual(["create_team", "join_free_agent", "view_market", "manage_roster"]);
    expect(() => registrationStateSchema.parse({ ...parsed, gender_division: null })).toThrow();
  });

  it("keeps optional marketplace profile fields nullable", () => {
    const parsed = freeAgentMarketplaceRowSchema.parse({
      participant_id: "11111111-1111-4111-8111-111111111111",
      athlete_id: "33333333-3333-4333-8333-333333333333",
      user_id: "22222222-2222-4222-8222-222222222222",
      full_name_ar: null,
      full_name_en: "Player",
      avatar_url: null,
      position: null,
      secondary_position: null,
      skill_level: null,
      years_playing: null,
      preferred_side: null,
      availability: null,
      bio: null,
      endorsement_count: 0,
      pending_invite_status: null,
    });
    expect(parsed.skill_level).toBeNull();
    expect(parsed.availability).toBeNull();
    for (const privateField of ["email", "phone", "athlete_number", "project_start_date", "registration_group"]) {
      expect(() => freeAgentMarketplaceRowSchema.parse({ ...parsed, [privateField]: "private" })).toThrow();
    }
  });

  it("strictly accepts only privacy-safe Football candidate fields", () => {
    const candidate = {
      athlete_id: "11111111-1111-4111-8111-111111111111",
      user_id: "22222222-2222-4222-8222-222222222222",
      full_name_ar: "علي",
      full_name_en: "Ali",
      avatar_url: null,
      activated: true,
      position: "GK",
      secondary_position: null,
      availability_status: "available" as const,
    };
    expect(footballRosterCandidateSchema.parse(candidate)).toEqual(candidate);
    for (const privateField of ["email", "phone", "athlete_number", "project_start_date", "registration_group"]) {
      expect(() => footballRosterCandidateSchema.parse({ ...candidate, [privateField]: "private" })).toThrow();
    }
  });

  it("keeps a candidate selectable when saved Football positions are legacy values", () => {
    const parsed = footballRosterCandidateSchema.parse({
      athlete_id: "11111111-1111-4111-8111-111111111111",
      user_id: "22222222-2222-4222-8222-222222222222",
      full_name_ar: null,
      full_name_en: "Legacy Player",
      avatar_url: null,
      activated: true,
      position: "SW",
      secondary_position: "GOALIE",
      availability_status: "available",
    });

    expect(parsed.position).toBeNull();
    expect(parsed.secondary_position).toBeNull();
    expect(parsed.availability_status).toBe("available");
  });

  it("strictly accepts only privacy-safe combined roster fields", () => {
    const member = {
      entry_kind: "participant" as const,
      entry_id: "11111111-1111-4111-8111-111111111111",
      athlete_id: "22222222-2222-4222-8222-222222222222",
      user_id: "33333333-3333-4333-8333-333333333333",
      tournament_id: "44444444-4444-4444-8444-444444444444",
      team_id: "55555555-5555-4555-8555-555555555555",
      full_name_ar: null,
      full_name_en: "Player",
      avatar_url: null,
      team_role: "substitute" as const,
      position: "CM",
      activation_status: "active" as const,
      rostered_at: "2026-07-18T12:00:00Z",
    };
    expect(tournamentRosterMemberSchema.parse(member)).toEqual(member);
    for (const privateField of ["email", "phone", "athlete_number", "project_start_date", "registration_group"]) {
      expect(() => tournamentRosterMemberSchema.parse({ ...member, [privateField]: "private" })).toThrow();
    }
  });

  it("validates the strict Football roster mutation result", () => {
    const result = {
      team: {
        id: "11111111-1111-4111-8111-111111111111",
        owner_user_id: "22222222-2222-4222-8222-222222222222",
        version: 1,
      },
      roster: [],
      counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 0 },
    };
    expect(footballRosterMutationResultSchema.parse(result)).toEqual(result);
    expect(() => footballRosterMutationResultSchema.parse({ ...result, email: "private@example.com" })).toThrow();
  });
});
