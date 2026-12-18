import { describe, expect, it, vi } from "vitest";
import { fetchAdminSportRegistrationCapabilities, fetchAdminTournamentWorkspace, fetchFootballRosterCandidates, fetchFreeAgentMarketplace, fetchRegistrationState, fetchTeamCandidates, fetchTournamentReadiness, fetchTournamentRoster } from "./registrationQueries";

const tournamentId = "11111111-1111-4111-8111-111111111111";
const participantId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const teamId = "44444444-4444-4444-8444-444444444444";

describe("registration projections", () => {
  it("fetches and parses all eight admin sport registration capabilities", async () => {
    const rows = [
      ["football", "team_or_free_agent", false, "football_balanced_league_playoffs"],
      ["padel", "team_only", true, "padel_groups_knockout"],
      ["volleyball", "team_only", false, "volleyball_groups_knockout"],
      ["tennis", "team_only", true, "generic_knockout"],
      ["cricket", "team_only", false, "generic_knockout"],
      ["table_tennis", "individual", true, "generic_knockout"],
      ["esports_fifa", "individual", true, "generic_knockout"],
      ["esports_tekken", "individual", true, "generic_knockout"],
    ].map(([sportKey, registrationPolicy, supportsFemale, rulesCode], index) => ({
      sport_id: `10000000-0000-4000-8000-00000000000${index + 1}`,
      sport_key: sportKey,
      name_ar: `رياضة ${index + 1}`,
      name_en: String(sportKey),
      registration_policy: registrationPolicy,
      supports_female: supportsFemale,
      rules_code: rulesCode,
    }));
    const rpc = vi.fn().mockResolvedValue({ data: rows, error: null });

    await expect(fetchAdminSportRegistrationCapabilities({ rpc })).resolves.toEqual(rows);
    expect(rpc).toHaveBeenCalledWith("get_admin_sport_tournament_capabilities", {});
  });

  it("keeps registration history visible after closure", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { registered: true, participant_id: participantId, mode: "free_agent", team_id: null, managed_team_id: userId, gender_division: "male", registration_policy: "team_or_free_agent", eligible: false, allowed_actions: [], blocking_codes: ["REGISTRATION_CLOSED"], primary_blocking_code: "REGISTRATION_CLOSED" }, error: null });
    await expect(fetchRegistrationState({ rpc }, tournamentId)).resolves.toMatchObject({ registered: true, participantId, teamId: null, managedTeamId: userId, eligible: false, blockingCodes: ["REGISTRATION_CLOSED"], primaryBlockingCode: "REGISTRATION_CLOSED" });
    expect(rpc).toHaveBeenCalledWith("get_registration_state", { p_tournament_id: tournamentId });
  });

  it("parses only approved free-market profile fields", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ participant_id: participantId, athlete_id: teamId, user_id: userId, full_name_ar: null, full_name_en: "Player", avatar_url: null, position: null, secondary_position: null, skill_level: null, years_playing: null, preferred_side: null, availability: null, bio: null, endorsement_count: 2, pending_invite_status: null }], error: null });
    await expect(fetchFreeAgentMarketplace({ rpc }, tournamentId)).resolves.toMatchObject([{ participantId, athleteId: teamId, userId, endorsementCount: 2, skillLevel: null, availability: null }]);
  });

  it("requests a bounded safe candidate page", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ user_id: userId, full_name_ar: null, full_name_en: "Candidate", avatar_url: null, position: null, secondary_position: null, is_registered: false, pending_invite: false }], error: null });
    await expect(fetchTeamCandidates({ rpc }, { teamId: participantId, search: " Candidate ", pageSize: 500 })).resolves.toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("get_team_candidates", { p_team_id: participantId, p_search: "Candidate", p_after_user_id: null, p_page_size: 50 });
  });

  it("returns stable readiness blocker codes", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ code: "REGISTRATION_STILL_OPEN", severity: "blocker", entity_type: "tournament", entity_id: tournamentId, details: {} }], error: null });
    await expect(fetchTournamentReadiness({ rpc }, tournamentId)).resolves.toMatchObject([{ code: "REGISTRATION_STILL_OPEN", severity: "blocker" }]);
  });

  it("searches a bounded Football athlete page with an opaque cursor", async () => {
    const row = { athlete_id: teamId, user_id: userId, full_name_ar: null, full_name_en: "Ali", avatar_url: null, activated: true, position: "GK", secondary_position: null, availability_status: "available" };
    const rpc = vi.fn().mockResolvedValue({ data: [row], error: null });

    await expect(fetchFootballRosterCandidates({ rpc }, {
      tournamentId, search: " Ali ", afterAthleteId: null, pageSize: 20,
    })).resolves.toEqual([row]);
    expect(rpc).toHaveBeenCalledWith("search_football_roster_candidates", {
      p_tournament_id: tournamentId,
      p_search: "Ali",
      p_after_athlete_id: null,
      p_page_size: 20,
    });
  });

  it("normalizes legacy saved positions without hiding an available candidate", async () => {
    const row = { athlete_id: teamId, user_id: userId, full_name_ar: null, full_name_en: "Legacy", avatar_url: null, activated: true, position: "SW", secondary_position: "GOALIE", availability_status: "available" };
    const rpc = vi.fn().mockResolvedValue({ data: [row], error: null });

    await expect(fetchFootballRosterCandidates({ rpc }, { tournamentId })).resolves.toEqual([
      { ...row, position: null, secondary_position: null },
    ]);

    rpc.mockResolvedValueOnce({ data: [{ ...row, email: "private@example.com" }], error: null });
    await expect(fetchFootballRosterCandidates({ rpc }, { tournamentId })).rejects.toThrow();
  });

  it.each([
    [0, 1],
    [500, 50],
    [20.9, 20],
    [Number.NaN, 20],
  ])("normalizes candidate page size %s to %s", async (pageSize, expected) => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    await fetchFootballRosterCandidates({ rpc }, { tournamentId, pageSize });
    expect(rpc).toHaveBeenCalledWith("search_football_roster_candidates", expect.objectContaining({
      p_page_size: expected,
    }));
  });

  it("gets the privacy-safe combined tournament roster", async () => {
    const row = { entry_kind: "reservation", entry_id: participantId, athlete_id: teamId, user_id: null, tournament_id: tournamentId, team_id: userId, full_name_ar: null, full_name_en: "Pending", avatar_url: null, team_role: "coach", position: null, activation_status: "pending", rostered_at: "2026-07-18T12:00:00Z" };
    const rpc = vi.fn().mockResolvedValue({ data: [row], error: null });

    await expect(fetchTournamentRoster({ rpc }, tournamentId)).resolves.toEqual([row]);
    expect(rpc).toHaveBeenCalledWith("get_tournament_roster", { p_tournament_id: tournamentId });
  });

  it("parses the canonical admin operations workspace", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {
      tournament: {
        id: tournamentId, name_ar: "بطولة", name_en: "Tournament", status: "upcoming",
        rules_code: "generic_knockout", rules_version: 1, version: 4,
        registration_open: false, registration_deadline: null, roster_locked: true,
        format: "team", format_meta: {}, max_teams: 8, team_size: 5, squad_min: 5, squad_max: 8,
        sport_id: null, starts_on: "2026-07-20", ends_on: "2026-07-21", fixture_revision: 0,
        ranking_revision: 0, default_venue: null, default_venue_address: null,
        default_venue_lat: null, default_venue_lng: null, gender_division: "male",
        registration_policy: "team_only", season_year: 2026,
      },
      capabilities: { groups: false, pots: false, automatic_draw: false, manual_fixtures: true, ranked_event: false, can_update_settings: true, can_start: false, can_finalize: false },
      teams: [], participants: [], pending_invites: 0, unassigned_free_agents: 0,
      readiness: [{ code: "FIXTURES_NOT_PUBLISHED", severity: "blocker", entity_type: "tournament", entity_id: tournamentId, details: {} }],
      groups: [], fixture_draws: [], matches: [], standings: [], rankings: [],
    }, error: null });

    const workspace = await fetchAdminTournamentWorkspace({ rpc }, tournamentId);
    expect(workspace.tournament.version).toBe(4);
    expect(workspace.capabilities.manual_fixtures).toBe(true);
    expect(workspace.readiness[0].code).toBe("FIXTURES_NOT_PUBLISHED");
    expect(rpc).toHaveBeenCalledWith("get_admin_tournament_workspace", { p_tournament_id: tournamentId });
  });
});
