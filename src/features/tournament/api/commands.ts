import { z } from "zod";
import {
  isoTimestampSchema,
  matchResultPayloadSchema,
  matchStatusSchema,
  matchSummarySchema,
  tournamentSummarySchema,
  uuidSchema,
  type MatchResultPayload,
  type MatchStatus,
} from "./contracts";
import { toTournamentError } from "./errors";

type RpcResult = PromiseLike<{ data: unknown; error: unknown }>;
export type RpcClient = { rpc(name: string, args: Record<string, unknown>): RpcResult };

const parseMatch = (value: unknown) => matchSummarySchema.parse(Array.isArray(value) ? value[0] : value);
const parseTournament = (value: unknown) => tournamentSummarySchema.parse(Array.isArray(value) ? value[0] : value);
const parseMatchArray = (value: unknown) => matchSummarySchema.array().parse(value);
const parseRecord = (value: unknown) => z.record(z.string(), z.unknown()).parse(Array.isArray(value) ? value[0] : value);
const parseVoid = (value: unknown) => {
  if (value !== null && value !== undefined) throw new Error("Expected void response");
  return undefined;
};

async function invoke<T>(client: RpcClient, name: string, args: Record<string, unknown>, parse: (value: unknown) => T): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw toTournamentError(error);
  try { return parse(data); } catch { throw toTournamentError({ message: "FAWZ_VALIDATION_FAILED" }); }
}
export function createTournamentCommands(client: RpcClient) {
  return {
    updateMatchLogistics: (input: {
      matchId: string; expectedVersion: number; scheduledAt: string | null; venue: string | null;
      venueAddress: string | null; venueLat: number | null; venueLng: number | null; notes: string | null;
    }) => invoke(client, "admin_update_match_logistics", {
      p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
      p_scheduled_at: input.scheduledAt ? isoTimestampSchema.parse(input.scheduledAt) : null, p_venue: input.venue, p_venue_address: input.venueAddress,
      p_venue_lat: input.venueLat, p_venue_lng: input.venueLng, p_notes: input.notes,
    }, parseMatch),

    batchUpdateMatchLogistics: (input: { tournamentId: string; updates: Array<{
      match_id: string; expected_version: number; scheduled_at: string | null; venue: string | null;
      venue_address: string | null; venue_lat: number | null; venue_lng: number | null; notes: string | null;
    }> }) => invoke(client, "admin_batch_update_match_logistics", {
      p_tournament_id: uuidSchema.parse(input.tournamentId),
      p_updates: input.updates.map((update) => ({
        ...update,
        match_id: uuidSchema.parse(update.match_id),
        scheduled_at: update.scheduled_at ? isoTimestampSchema.parse(update.scheduled_at) : null,
      })),
    }, parseMatchArray),

    transitionMatch: (input: {
      matchId: string; expectedVersion: number; toStatus: MatchStatus; reason: string | null;
      currentMinute: number | null; currentPeriod: string | null;
    }) => invoke(client, "admin_transition_match", {
      p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
      p_to_status: matchStatusSchema.parse(input.toStatus), p_reason: input.reason,
      p_current_minute: input.currentMinute, p_current_period: input.currentPeriod,
    }, parseMatch),

    submitMatchResult: (input: { matchId: string; expectedVersion: number; result: MatchResultPayload; reason?: string }) => invoke(
      client, input.reason ? "admin_submit_match_result_with_reason" : "admin_submit_match_result", {
        p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
        p_result_payload: matchResultPayloadSchema.parse(input.result),
        ...(input.reason ? { p_reason: input.reason } : {}),
      }, parseMatch,
    ),

    correctMatchResult: (input: { matchId: string; expectedVersion: number; result: MatchResultPayload; reason: string }) => invoke(
      client, "admin_correct_match_result", {
        p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
        p_result_payload: matchResultPayloadSchema.parse(input.result), p_reason: input.reason,
      }, parseMatch,
    ),

    rollbackMatchResult: (input: { matchId: string; expectedVersion: number; reason: string }) => invoke(
      client, "admin_rollback_match_result", {
        p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion, p_reason: input.reason,
      }, parseMatch,
    ),

    upsertMatchEvent: (input: {
      matchId: string; expectedVersion: number; eventId: string | null;
      event: { event_type: string; minute: number | null; team_id: string | null; user_id: string | null; note: string | null };
    }) => invoke(client, "admin_upsert_match_event", {
      p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
      p_event_id: input.eventId ? uuidSchema.parse(input.eventId) : null,
      p_event: {
        event_type: z.string().trim().min(1).max(80).parse(input.event.event_type),
        minute: input.event.minute,
        team_id: input.event.team_id ? uuidSchema.parse(input.event.team_id) : null,
        user_id: input.event.user_id ? uuidSchema.parse(input.event.user_id) : null,
        note: input.event.note,
      },
    }, parseRecord),

    deleteMatchEvent: (input: { matchId: string; expectedVersion: number; eventId: string }) => invoke(
      client, "admin_delete_match_event", {
        p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
        p_event_id: uuidSchema.parse(input.eventId),
      }, parseVoid,
    ),

    publishMatchLineup: (input: {
      matchId: string; teamId: string; expectedVersion: number;
      entries: Array<{ participant_id: string; role: "starter" | "substitute" | "coach" | "manager"; position: string | null; shirt_number: number | null }>;
    }) => invoke(client, "admin_publish_match_lineup", {
      p_match_id: uuidSchema.parse(input.matchId), p_team_id: uuidSchema.parse(input.teamId),
      p_expected_version: input.expectedVersion,
      p_entries: input.entries.map((entry) => ({ ...entry, participant_id: uuidSchema.parse(entry.participant_id) })),
    }, parseRecord),

    createMatch: (input: {
      tournamentId: string; expectedTournamentVersion: number; groupId: string | null; stage: string;
      round: number; matchOrder: number; participantAId: string | null; participantBId: string | null;
    }) => invoke(client, "admin_create_match", {
      p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_tournament_version: input.expectedTournamentVersion,
      p_group_id: input.groupId, p_stage: input.stage, p_round: input.round, p_match_order: input.matchOrder,
      p_participant_a_id: input.participantAId, p_participant_b_id: input.participantBId,
    }, parseMatch),

    deleteUnplayedMatch: (input: { matchId: string; expectedVersion: number }) => invoke(
      client, "admin_delete_unplayed_match", {
        p_match_id: uuidSchema.parse(input.matchId), p_expected_version: input.expectedVersion,
      }, parseVoid,
    ),

    finalizeTournament: (input: { tournamentId: string; expectedVersion: number; reason: string }) => invoke(
      client, "admin_finalize_tournament", {
        p_tournament_id: uuidSchema.parse(input.tournamentId), p_expected_version: input.expectedVersion, p_reason: input.reason,
      }, parseTournament,
    ),
  };
}

export { createRegistrationCommands } from "./registrationCommands";
