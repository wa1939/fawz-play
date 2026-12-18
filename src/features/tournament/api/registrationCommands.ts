import { z } from "zod";
import {
  footballPositionSchema, footballRosterMutationResultSchema, footballRosterRoleSchema,
  isoTimestampSchema, participantSchema, registrationModeSchema, teamInviteSchema, teamRoleSchema,
  tournamentTeamSchema, uuidSchema, type TeamRole,
} from "./contracts";
import type { FootballRosterRole, FootballRosterSelection } from "../footballRosterDraft";
import type { RpcClient } from "./commands";
import { toTournamentError } from "./errors";

async function call<T>(client: RpcClient, name: string, args: Record<string, unknown>, parse: (value: unknown) => T): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw toTournamentError(error);
  try { return parse(Array.isArray(data) && data.length === 1 ? data[0] : data); }
  catch { throw toTournamentError({ message: "FAWZ_VALIDATION_FAILED" }); }
}
const tournamentMutationSchema = z.object({ id: uuidSchema, version: z.number().int().nonnegative(), status: z.enum(["upcoming", "in_progress", "completed"]) }).passthrough();
const integerSchema = z.number().int().nonnegative();
const voidSchema = z.union([z.null(), z.undefined()]);
const reasonSchema = z.string().trim().min(1).max(500);
const nullableFootballPositionSchema = footballPositionSchema.nullable();

export function createRegistrationCommands(client: RpcClient) {
  return {
    registerForTournament: (input: { tournamentId: string; mode: "free_agent" | "individual" }) => call(client, "register_for_tournament", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_registration_mode: registrationModeSchema.parse(input.mode) }, participantSchema.parse),
    unregisterFromTournament: (input: { tournamentId: string }) => call(client, "unregister_from_tournament", { p_tournament_id: uuidSchema.parse(input.tournamentId) }, voidSchema.parse),
    createTeam: (input: { tournamentId: string; name: string; crestUrl: string | null; clubCode: string | null; role: TeamRole; position: string | null }) => call(client, "create_team", {
      p_tournament_id: uuidSchema.parse(input.tournamentId),
      p_team: { name: z.string().trim().min(1).max(120).parse(input.name), crest_url: input.crestUrl, club_code: input.clubCode, role: teamRoleSchema.parse(input.role), position: input.position },
    }, tournamentTeamSchema.parse),
    registerFootballTeam: (input: {
      tournamentId: string;
      teamName: string;
      creatorRole: FootballRosterRole;
      creatorPosition: FootballRosterSelection["position"];
      selections: FootballRosterSelection[];
    }) => call(client, "register_football_team", {
      p_tournament_id: uuidSchema.parse(input.tournamentId),
      p_team_name: z.string().trim().min(1).max(120).parse(input.teamName),
      p_creator_role: footballRosterRoleSchema.parse(input.creatorRole),
      p_creator_position: nullableFootballPositionSchema.parse(input.creatorPosition),
      p_selections: input.selections.map((selection) => ({
        athlete_id: uuidSchema.parse(selection.athleteId),
        role: footballRosterRoleSchema.parse(selection.role),
        position: nullableFootballPositionSchema.parse(selection.position),
      })),
    }, footballRosterMutationResultSchema.parse),
    fillFootballRosterVacancy: (input: {
      teamId: string;
      expectedTeamVersion: number;
      athleteId: string;
      role: FootballRosterRole;
      position: FootballRosterSelection["position"];
    }) => call(client, "fill_football_roster_vacancy", {
      p_team_id: uuidSchema.parse(input.teamId),
      p_expected_team_version: z.number().int().nonnegative().parse(input.expectedTeamVersion),
      p_athlete_id: uuidSchema.parse(input.athleteId),
      p_role: footballRosterRoleSchema.parse(input.role),
      p_position: nullableFootballPositionSchema.parse(input.position),
    }, footballRosterMutationResultSchema.parse),
    removeFootballRosterMember: (input: {
      teamId: string;
      expectedTeamVersion: number;
      memberKind: "participant" | "reservation";
      memberId: string;
    }) => call(client, "remove_football_roster_member", {
      p_team_id: uuidSchema.parse(input.teamId),
      p_expected_team_version: z.number().int().nonnegative().parse(input.expectedTeamVersion),
      p_member_kind: z.enum(["participant", "reservation"]).parse(input.memberKind),
      p_member_id: uuidSchema.parse(input.memberId),
    }, footballRosterMutationResultSchema.parse),
    updateTeamPresentation: (input: { teamId: string; expectedVersion: number; name: string; crestUrl: string | null; clubCode: string | null }) => call(client, "update_team_presentation", { p_team_id: uuidSchema.parse(input.teamId), p_expected_version: input.expectedVersion, p_name: z.string().trim().min(1).max(120).parse(input.name), p_crest_url: input.crestUrl, p_club_code: input.clubCode }, tournamentTeamSchema.parse),
    sendTeamInvite: (input: { teamId: string; expectedTeamVersion: number; inviteeUserId: string; requestedRole: TeamRole; requestedPosition: string | null; message: string | null }) => call(client, "send_team_invite", { p_team_id: uuidSchema.parse(input.teamId), p_expected_team_version: input.expectedTeamVersion, p_invitee_user_id: uuidSchema.parse(input.inviteeUserId), p_requested_role: teamRoleSchema.parse(input.requestedRole), p_requested_position: input.requestedPosition, p_message: input.message }, teamInviteSchema.parse),
    acceptTeamInvite: (input: { inviteId: string }) => call(client, "accept_team_invite", { p_invite_id: uuidSchema.parse(input.inviteId) }, participantSchema.parse),
    declineTeamInvite: (input: { inviteId: string; reason: string }) => call(client, "decline_team_invite", { p_invite_id: uuidSchema.parse(input.inviteId), p_reason: reasonSchema.parse(input.reason) }, teamInviteSchema.parse),
    cancelTeamInvite: (input: { inviteId: string }) => call(client, "cancel_team_invite", { p_invite_id: uuidSchema.parse(input.inviteId) }, teamInviteSchema.parse),
    leaveTournamentTeam: (input: { tournamentId: string }) => call(client, "leave_tournament_team", { p_tournament_id: uuidSchema.parse(input.tournamentId) }, voidSchema.parse),
    captainUpdateTeamMember: (input: { teamId: string; participantId: string; expectedTeamVersion: number; role: TeamRole; position: string | null }) => call(client, "captain_update_team_member", { p_team_id: uuidSchema.parse(input.teamId), p_participant_id: uuidSchema.parse(input.participantId), p_expected_team_version: input.expectedTeamVersion, p_role: teamRoleSchema.parse(input.role), p_position: input.position }, participantSchema.parse),
    captainRemoveTeamMember: (input: { teamId: string; participantId: string; expectedTeamVersion: number }) => call(client, "captain_remove_team_member", { p_team_id: uuidSchema.parse(input.teamId), p_participant_id: uuidSchema.parse(input.participantId), p_expected_team_version: input.expectedTeamVersion }, voidSchema.parse),
    captainTransferTeam: (input: { teamId: string; newCaptainUserId: string; expectedTeamVersion: number }) => call(client, "transfer_team_captain", { p_team_id: uuidSchema.parse(input.teamId), p_new_captain_user_id: uuidSchema.parse(input.newCaptainUserId), p_expected_team_version: input.expectedTeamVersion }, tournamentTeamSchema.parse),
    adminLockRosters: (input: { tournamentId: string; expectedVersion: number; locked: boolean }) => call(client, "admin_lock_rosters", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_version: input.expectedVersion, p_locked: input.locked }, tournamentMutationSchema.parse),
    adminSetRegistrationState: (input: { tournamentId: string; expectedVersion: number; registrationOpen: boolean; registrationDeadline: string | null }) => call(client, "admin_set_registration_state", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_version: input.expectedVersion, p_registration_open: input.registrationOpen, p_registration_deadline: input.registrationDeadline ? isoTimestampSchema.parse(input.registrationDeadline) : null }, tournamentMutationSchema.parse),
    adminAssignFreeAgents: (input: { tournamentId: string; expectedVersion: number; randomSeed: string }) => call(client, "admin_assign_free_agents", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_version: input.expectedVersion, p_random_seed: z.string().trim().min(1).parse(input.randomSeed) }, integerSchema.parse),
    adminPreviewFreeAgentFormation: (input: { tournamentId: string; captainUserIds: string[] }) => call(client, "admin_preview_free_agent_formation", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_captain_user_ids: z.array(uuidSchema).min(1).parse(input.captainUserIds) }, z.object({ eligible_players: integerSchema, players_per_team: integerSchema, team_count: integerSchema, remainder: integerSchema, valid: z.boolean(), staff_required_per_team: z.object({ coach: integerSchema, manager: integerSchema }).strict() }).strict().parse),
    adminFormFreeAgentTeams: (input: { tournamentId: string; expectedVersion: number; captainUserIds: string[]; randomSeed: string }) => call(client, "admin_form_free_agent_teams", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_version: input.expectedVersion, p_captain_user_ids: z.array(uuidSchema).min(1).parse(input.captainUserIds), p_random_seed: z.string().trim().min(1).parse(input.randomSeed) }, z.object({ teams_created: integerSchema, players_assigned: integerSchema }).parse),
    adminStartTournament: (input: { tournamentId: string; expectedVersion: number }) => call(client, "admin_start_tournament", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_version: input.expectedVersion }, tournamentMutationSchema.parse),
    adminRemoveRegistration: (input: { tournamentId: string; participantId: string; reason: string }) => call(client, "admin_remove_registration", { p_tournament_id: uuidSchema.parse(input.tournamentId), p_participant_id: uuidSchema.parse(input.participantId), p_reason: reasonSchema.parse(input.reason) }, voidSchema.parse),
  };
}
