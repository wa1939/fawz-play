import {
  adminTournamentWorkspaceSchema, footballRosterCandidateSchema, freeAgentMarketplaceRowSchema, readinessItemSchema, registrationStateSchema, sportRegistrationCapabilitySchema, teamCandidateSchema, tournamentRosterMemberSchema, uuidSchema,
  type AdminMatchWorkspace, type FootballRosterCandidate, type FreeAgentMarketplaceRow, type ReadinessItem, type RegistrationState, type TeamCandidate, type TournamentRosterMember,
} from "./contracts";
import type { RpcClient } from "./commands";
import { toTournamentError, type TournamentErrorCode } from "./errors";
import { normalizeFootballRosterCandidatePageSize } from "./queryKeys";

async function rpcData(client: RpcClient, name: string, args: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw toTournamentError(error);
  return data;
}

export async function fetchAdminSportRegistrationCapabilities(client: RpcClient) {
  return sportRegistrationCapabilitySchema.array().parse(
    await rpcData(client, "get_admin_sport_tournament_capabilities", {}),
  );
}

export async function fetchRegistrationState(client: RpcClient, tournamentId: string): Promise<RegistrationState> {
  const row = registrationStateSchema.parse(await rpcData(client, "get_registration_state", { p_tournament_id: uuidSchema.parse(tournamentId) }));
  return {
    registered: row.registered,
    participantId: row.participant_id,
    mode: row.mode,
    teamId: row.team_id,
    managedTeamId: row.managed_team_id,
    genderDivision: row.gender_division,
    registrationPolicy: row.registration_policy,
    eligible: row.eligible,
    allowedActions: row.allowed_actions,
    blockingCodes: row.blocking_codes as TournamentErrorCode[],
    primaryBlockingCode: row.primary_blocking_code as TournamentErrorCode | null,
  };
}

export async function fetchFreeAgentMarketplace(client: RpcClient, tournamentId: string): Promise<FreeAgentMarketplaceRow[]> {
  return freeAgentMarketplaceRowSchema.array().parse(await rpcData(client, "get_free_agent_marketplace", { p_tournament_id: uuidSchema.parse(tournamentId) })).map((row) => ({ participantId: row.participant_id, athleteId: row.athlete_id, userId: row.user_id, fullNameAr: row.full_name_ar, fullNameEn: row.full_name_en, avatarUrl: row.avatar_url, position: row.position, secondaryPosition: row.secondary_position, skillLevel: row.skill_level, yearsPlaying: row.years_playing, preferredSide: row.preferred_side, availability: row.availability, bio: row.bio, endorsementCount: row.endorsement_count, pendingInviteStatus: row.pending_invite_status }));
}

export async function fetchFootballRosterCandidates(client: RpcClient, input: {
  tournamentId: string;
  search?: string;
  afterAthleteId?: string | null;
  pageSize?: number;
}): Promise<FootballRosterCandidate[]> {
  return footballRosterCandidateSchema.array().parse(await rpcData(client, "search_football_roster_candidates", {
    p_tournament_id: uuidSchema.parse(input.tournamentId),
    p_search: input.search?.trim() || "",
    p_after_athlete_id: input.afterAthleteId ? uuidSchema.parse(input.afterAthleteId) : null,
    p_page_size: normalizeFootballRosterCandidatePageSize(input.pageSize),
  }));
}

export async function fetchTournamentRoster(client: RpcClient, tournamentId: string): Promise<TournamentRosterMember[]> {
  return tournamentRosterMemberSchema.array().parse(await rpcData(client, "get_tournament_roster", {
    p_tournament_id: uuidSchema.parse(tournamentId),
  }));
}

export async function fetchTeamCandidates(client: RpcClient, input: { teamId: string; search?: string; afterUserId?: string | null; pageSize?: number }): Promise<TeamCandidate[]> {
  return teamCandidateSchema.array().parse(await rpcData(client, "get_team_candidates", {
    p_team_id: uuidSchema.parse(input.teamId),
    p_search: input.search?.trim() || "",
    p_after_user_id: input.afterUserId ? uuidSchema.parse(input.afterUserId) : null,
    p_page_size: Math.min(Math.max(input.pageSize ?? 20, 1), 50),
  }));
}

export async function fetchTournamentReadiness(client: RpcClient, tournamentId: string): Promise<ReadinessItem[]> {
  return readinessItemSchema.array().parse(await rpcData(client, "get_tournament_readiness", { p_tournament_id: uuidSchema.parse(tournamentId) }));
}

export async function fetchAdminTournamentWorkspace(client: RpcClient, tournamentId: string): Promise<AdminMatchWorkspace> {
  const value = await rpcData(client, "get_admin_tournament_workspace", { p_tournament_id: uuidSchema.parse(tournamentId) });
  try { return adminTournamentWorkspaceSchema.parse(value); }
  catch { throw toTournamentError({ message: "FAWZ_VALIDATION_FAILED" }); }
}
