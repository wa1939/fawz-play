import { describe, expect, it, vi } from "vitest";
import { createRegistrationCommands } from "./registrationCommands";

const tournamentId = "11111111-1111-4111-8111-111111111111";
const teamId = "22222222-2222-4222-8222-222222222222";
const inviteId = "33333333-3333-4333-8333-333333333333";
const athleteId = "44444444-4444-4444-8444-444444444444";

const rosterResult = {
  team: { id: teamId, owner_user_id: inviteId, version: 1 },
  roster: [],
  counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 0 },
};

describe("transactional registration commands", () => {
  it("registers through the canonical RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: inviteId, tournament_id: tournamentId, user_id: teamId, team_id: null, is_free_agent: true, team_role: null, position: null, registered_at: "2026-07-17T00:00:00Z" }, error: null });
    const commands = createRegistrationCommands({ rpc });
    await commands.registerForTournament({ tournamentId, mode: "free_agent" });
    expect(rpc).toHaveBeenCalledWith("register_for_tournament", { p_tournament_id: tournamentId, p_registration_mode: "free_agent" });
  });

  it("creates only a captain-owned team payload", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: teamId, tournament_id: tournamentId, name: "Titans XI", crest_url: null, club_code: "ENG", captain_user_id: inviteId, owner_user_id: inviteId, entry_kind: "team", is_locked: false, pot: null, seed: null, version: 1, created_at: "2026-07-17T00:00:00Z" }, error: null });
    const commands = createRegistrationCommands({ rpc });
    await commands.createTeam({ tournamentId, name: "Titans XI", crestUrl: null, clubCode: "ENG", role: "starter", position: "goalkeeper" });
    expect(rpc).toHaveBeenCalledWith("create_team", { p_tournament_id: tournamentId, p_team: { name: "Titans XI", crest_url: null, club_code: "ENG", role: "starter", position: "goalkeeper" } });
  });

  it("serializes invite acceptance without client retries", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: inviteId, tournament_id: tournamentId, user_id: teamId, team_id: teamId, is_free_agent: false, team_role: "substitute", position: "defender", registered_at: "2026-07-17T00:00:00Z" }, error: null });
    const commands = createRegistrationCommands({ rpc });
    await commands.acceptTeamInvite({ inviteId });
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("accept_team_invite", { p_invite_id: inviteId });
  });

  it("starts a tournament only through the guarded command", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: tournamentId, version: 9, status: "in_progress" }, error: null });
    const commands = createRegistrationCommands({ rpc });
    await commands.adminStartTournament({ tournamentId, expectedVersion: 8 });
    expect(rpc).toHaveBeenCalledWith("admin_start_tournament", { p_tournament_id: tournamentId, p_expected_version: 8 });
  });

  it("parses the exact free-player formation preview contract", async () => {
    const preview = {
      eligible_players: 28,
      players_per_team: 14,
      team_count: 2,
      remainder: 0,
      valid: true,
      staff_required_per_team: { coach: 1, manager: 1 },
    };
    const rpc = vi.fn().mockResolvedValue({ data: preview, error: null });
    const commands = createRegistrationCommands({ rpc });

    await expect(commands.adminPreviewFreeAgentFormation({ tournamentId, captainUserIds: [inviteId, teamId] })).resolves.toEqual(preview);
    expect(rpc).toHaveBeenCalledWith("admin_preview_free_agent_formation", {
      p_tournament_id: tournamentId,
      p_captain_user_ids: [inviteId, teamId],
    });
  });

  it("rejects the legacy squad-range formation preview", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { eligible_players: 28, team_count: 2, squad_min: 14, squad_max: 14, remainder: 0, valid: true },
      error: null,
    });
    const commands = createRegistrationCommands({ rpc });

    await expect(commands.adminPreviewFreeAgentFormation({ tournamentId, captainUserIds: [inviteId] })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("transfers captaincy with an optimistic team version", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: teamId, tournament_id: tournamentId, name: "Titans XI", crest_url: null, club_code: null, captain_user_id: inviteId, owner_user_id: inviteId, entry_kind: "team", is_locked: false, pot: null, seed: null, version: 3, created_at: "2026-07-17T00:00:00Z" }, error: null });
    const commands = createRegistrationCommands({ rpc });
    await commands.captainTransferTeam({ teamId, newCaptainUserId: inviteId, expectedTeamVersion: 2 });
    expect(rpc).toHaveBeenCalledWith("transfer_team_captain", { p_team_id: teamId, p_new_captain_user_id: inviteId, p_expected_team_version: 2 });
  });

  it("maps stable roster errors", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "FAWZ_PLAYER_ALREADY_CLAIMED" } });
    const commands = createRegistrationCommands({ rpc });
    await expect(commands.acceptTeamInvite({ inviteId })).rejects.toMatchObject({ code: "PLAYER_ALREADY_CLAIMED" });
  });

  it("registers an exact complete Football roster atomically", async () => {
    const selections = [{ athleteId, role: "player" as const, position: "GK" as const }];
    const rpc = vi.fn().mockResolvedValue({ data: rosterResult, error: null });
    const commands = createRegistrationCommands({ rpc });

    await expect(commands.registerFootballTeam({
      tournamentId,
      teamName: " Titans XI ",
      creatorRole: "manager",
      creatorPosition: null,
      selections,
    })).resolves.toEqual(rosterResult);
    expect(rpc).toHaveBeenCalledWith("register_football_team", {
      p_tournament_id: tournamentId,
      p_team_name: "Titans XI",
      p_creator_role: "manager",
      p_creator_position: null,
      p_selections: [{ athlete_id: athleteId, role: "player", position: "GK" }],
    });
  });

  it("fills a Football roster vacancy with exact optimistic arguments", async () => {
    const result = { ...rosterResult, team: { ...rosterResult.team, captain_user_id: null, version: 2 }, entry: { entry_kind: "reservation", entry_id: inviteId, athlete_id: athleteId, team_role: "coach", position: null } };
    const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
    const commands = createRegistrationCommands({ rpc });

    await expect(commands.fillFootballRosterVacancy({ teamId, expectedTeamVersion: 1, athleteId, role: "coach", position: null })).resolves.toEqual(result);
    expect(rpc).toHaveBeenCalledWith("fill_football_roster_vacancy", {
      p_team_id: teamId,
      p_expected_team_version: 1,
      p_athlete_id: athleteId,
      p_role: "coach",
      p_position: null,
    });
  });

  it("removes an active or reserved Football roster member exactly", async () => {
    const result = { ...rosterResult, team: { ...rosterResult.team, captain_user_id: null, version: 2 }, removed: { member_kind: "participant", member_id: inviteId, user_id: athleteId, team_role: "substitute", position: "CM" } };
    const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
    const commands = createRegistrationCommands({ rpc });

    await expect(commands.removeFootballRosterMember({ teamId, expectedTeamVersion: 1, memberKind: "participant", memberId: inviteId })).resolves.toEqual(result);
    expect(rpc).toHaveBeenCalledWith("remove_football_roster_member", {
      p_team_id: teamId,
      p_expected_team_version: 1,
      p_member_kind: "participant",
      p_member_id: inviteId,
    });
  });
});
