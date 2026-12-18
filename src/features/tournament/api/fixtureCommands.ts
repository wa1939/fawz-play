import { z } from "zod";
import {
  fixtureDrawSchema,
  fixtureManifestSchema,
  ruleCodeSchema,
  tournamentStageSchema,
  tournamentSummarySchema,
  uuidSchema,
  type FixtureManifest,
  type RuleCode,
  type TournamentStage,
} from "./contracts";
import type { RpcClient } from "./commands";
import { toTournamentError } from "./errors";

async function call<T>(
  client: RpcClient,
  name: string,
  args: Record<string, unknown>,
  parse: (value: unknown) => T,
): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw toTournamentError(error);
  try {
    return parse(data);
  } catch {
    throw toTournamentError({ message: "FAWZ_VALIDATION_FAILED" });
  }
}

const integerSchema = z.number().int().nonnegative();
const rowsSchema = z.array(z.record(z.string(), z.unknown()));

export function createFixtureCommands(client: RpcClient) {
  return {
    createTournament: (input: { tournament: Record<string, unknown>; rulesCode: RuleCode; formatMeta: Record<string, unknown> }) =>
      call(client, "admin_create_tournament", {
        p_tournament: input.tournament,
        p_rules_code: ruleCodeSchema.parse(input.rulesCode),
        p_format_meta: input.formatMeta,
      }, (value) => tournamentSummarySchema.parse(Array.isArray(value) ? value[0] : value)),

    updateTournamentSettings: (input: { tournamentId: string; expectedVersion: number; patch: Record<string, unknown> }) =>
      call(client, "admin_update_tournament_settings", {
        p_tournament_id: uuidSchema.parse(input.tournamentId),
        p_expected_version: input.expectedVersion,
        p_patch: input.patch,
      }, (value) => tournamentSummarySchema.parse(Array.isArray(value) ? value[0] : value)),

    setTournamentRules: (input: { tournamentId: string; expectedVersion: number; rulesCode: RuleCode; formatMeta: Record<string, unknown> }) =>
      call(client, "admin_set_tournament_rules", {
        p_tournament_id: uuidSchema.parse(input.tournamentId),
        p_expected_version: input.expectedVersion,
        p_rules_code: ruleCodeSchema.parse(input.rulesCode),
        p_format_meta: input.formatMeta,
      }, (value) => tournamentSummarySchema.parse(Array.isArray(value) ? value[0] : value)),

    setTeamPots: (input: { tournamentId: string; expectedVersion: number; assignments: unknown[] }) =>
      call(client, "admin_set_team_pots", {
        p_tournament_id: uuidSchema.parse(input.tournamentId),
        p_expected_version: input.expectedVersion,
        p_assignments: input.assignments,
      }, (value) => rowsSchema.parse(value)),

    setGroups: (input: { tournamentId: string; expectedVersion: number; groups: unknown[] }) =>
      call(client, "admin_set_groups", {
        p_tournament_id: uuidSchema.parse(input.tournamentId),
        p_expected_version: input.expectedVersion,
        p_groups: input.groups,
      }, (value) => rowsSchema.parse(value)),

    previewFixtures: (input: {
      tournamentId: string;
      stage: TournamentStage;
      randomSeed: string;
      idempotencyKey: string;
      manualManifest: FixtureManifest | null;
    }) => call(client, "admin_preview_fixtures", {
      p_tournament_id: uuidSchema.parse(input.tournamentId),
      p_stage: tournamentStageSchema.parse(input.stage),
      p_random_seed: z.string().trim().min(1).parse(input.randomSeed),
      p_idempotency_key: uuidSchema.parse(input.idempotencyKey),
      p_manual_manifest: input.manualManifest ? fixtureManifestSchema.parse(input.manualManifest) : null,
    }, (value) => fixtureDrawSchema.parse(Array.isArray(value) ? value[0] : value)),

    publishFixtureDraw: (input: { fixtureDrawId: string; expectedTournamentVersion: number }) =>
      call(client, "admin_publish_fixture_draw_scheduled", {
        p_fixture_draw_id: uuidSchema.parse(input.fixtureDrawId),
        p_expected_tournament_version: input.expectedTournamentVersion,
      }, (value) => integerSchema.parse(value)),

    resetUnstartedFixtures: (input: { tournamentId: string; expectedVersion: number; stage: TournamentStage; reason: string }) =>
      call(client, "admin_reset_unstarted_fixtures", {
        p_tournament_id: uuidSchema.parse(input.tournamentId),
        p_expected_version: input.expectedVersion,
        p_stage: tournamentStageSchema.parse(input.stage),
        p_reason: z.string().trim().min(1).parse(input.reason),
      }, (value) => integerSchema.parse(value)),

    resolveTiebreak: (input: {
      tournamentId: string;
      expectedVersion: number;
      groupId: string | null;
      stage: TournamentStage;
      standingsRevision: string;
      orderedTeamIds: string[];
      reason: string;
    }) => call(client, "admin_resolve_tiebreak", {
      p_tournament_id: uuidSchema.parse(input.tournamentId),
      p_expected_version: input.expectedVersion,
      p_group_id: input.groupId ? uuidSchema.parse(input.groupId) : null,
      p_stage: tournamentStageSchema.parse(input.stage),
      p_standings_revision: z.string().min(1).parse(input.standingsRevision),
      p_ordered_team_ids: z.array(uuidSchema).min(2).parse(input.orderedTeamIds),
      p_reason: z.string().trim().min(1).parse(input.reason),
    }, (value) => rowsSchema.parse(value)),

    setRankings: (input: { tournamentId: string; expectedVersion: number; rankings: unknown[]; reason: string }) =>
      call(client, "admin_set_rankings", {
        p_tournament_id: uuidSchema.parse(input.tournamentId),
        p_expected_version: input.expectedVersion,
        p_rankings: input.rankings,
        p_reason: z.string().trim().min(1).parse(input.reason),
      }, (value) => rowsSchema.parse(value)),
  };
}
