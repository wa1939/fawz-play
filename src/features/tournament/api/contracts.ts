import { z } from "zod";
import { FOOTBALL_POSITION_CODES } from "@/lib/positions";

export const uuidSchema = z.string().uuid();
export const isoTimestampSchema = z.string().datetime({ offset: true });
export const matchStatusSchema = z.enum([
  "draft", "scheduled", "live", "completed", "postponed", "cancelled",
]);
export const genderDivisionSchema = z.enum(["male", "female"]);
export const registrationPolicySchema = z.enum(["team_only", "team_or_free_agent", "individual"]);
export const ruleCodeSchema = z.enum([
  "football_balanced_league_playoffs",
  "padel_groups_knockout",
  "volleyball_groups_knockout",
  "generic_knockout",
  "generic_league",
  "manual_ranked_event",
]);
export const sportRegistrationCapabilitySchema = z.object({
  sport_id: uuidSchema,
  sport_key: z.string().min(1),
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
  registration_policy: registrationPolicySchema,
  supports_female: z.boolean(),
  rules_code: ruleCodeSchema,
}).strict();
export const registrationActionSchema = z.enum([
  "create_team", "join_free_agent", "register_individual", "accept_team_invite",
  "decline_team_invite", "manage_roster", "transfer_captain", "leave_team", "withdraw", "view_market",
]);

const nonnegativeInteger = z.number().int().nonnegative();
const sideSchema = z.enum(["home", "away"]);
const penaltiesSchema = z.object({
  kind: z.literal("penalties"), home: nonnegativeInteger, away: nonnegativeInteger,
}).strict().refine(({ home, away }) => home !== away, "Penalty scores must be decisive");
const walkoverDeciderSchema = z.object({ kind: z.literal("walkover"), winner: sideSchema }).strict();
const adminDecisionSchema = z.object({
  kind: z.literal("admin_decision"), winner: sideSchema, note: z.string().trim().min(1).max(500),
}).strict();

export const aggregateResultPayloadSchema = z.object({
  schema_version: z.literal(1),
  kind: z.literal("aggregate"),
  home: nonnegativeInteger,
  away: nonnegativeInteger,
  decider: z.union([penaltiesSchema, walkoverDeciderSchema, adminDecisionSchema]).optional(),
}).strict();

const setSchema = z.object({
  home: nonnegativeInteger,
  away: nonnegativeInteger,
  home_tiebreak: nonnegativeInteger.optional(),
  away_tiebreak: nonnegativeInteger.optional(),
}).strict().refine(({ home, away }) => home !== away, "Each set must be decisive").refine(
  ({ home_tiebreak, away_tiebreak }) => (home_tiebreak == null) === (away_tiebreak == null),
  "Both tiebreak scores are required",
);

export const setsResultPayloadSchema = z.object({
  schema_version: z.literal(1),
  kind: z.literal("sets"),
  sets: z.array(setSchema).min(1).max(15),
  walkover: sideSchema.optional(),
}).strict();

export const matchResultPayloadSchema = z.discriminatedUnion("kind", [
  aggregateResultPayloadSchema,
  setsResultPayloadSchema,
]);

export const matchSummarySchema = z.object({
  id: uuidSchema,
  tournament_id: uuidSchema,
  status: matchStatusSchema,
  stage: z.string(),
  version: z.number().int().nonnegative(),
  result_revision: z.number().int().nonnegative(),
  result_payload: matchResultPayloadSchema.nullable(),
  scheduled_at: isoTimestampSchema.nullable(),
  scheduled_end_at: isoTimestampSchema.nullable().optional(),
  venue: z.string().nullable(),
  venue_address: z.string().nullable(),
  venue_lat: z.coerce.number().nullable(),
  venue_lng: z.coerce.number().nullable(),
  notes: z.string().nullable(),
  participant_a_id: uuidSchema.nullable(),
  participant_b_id: uuidSchema.nullable(),
  winner_id: uuidSchema.nullable(),
  is_live: z.boolean(),
  minute: z.number().int().nullable(),
  current_period: z.string().nullable(),
}).passthrough();

export const tournamentSummarySchema = z.object({
  id: uuidSchema,
  name_ar: z.string().nullable(),
  name_en: z.string().nullable(),
  status: z.enum(["upcoming", "in_progress", "completed"]),
  rules_code: z.string(),
  rules_version: z.number().int().positive(),
  version: z.number().int().nonnegative(),
}).passthrough();

export const athleteTeamSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1),
  crest_url: z.string().nullable().optional(),
}).passthrough();

export const athleteSportSchema = z.object({
  id: uuidSchema,
  key: z.string().min(1),
  name_ar: z.string().nullable(),
  name_en: z.string().nullable(),
}).passthrough();

export const athleteTournamentSchema = tournamentSummarySchema.extend({
  sport: athleteSportSchema.nullable().optional(),
  registration_open: z.boolean(),
  registration_deadline: isoTimestampSchema.nullable(),
  roster_locked: z.boolean(),
  default_venue: z.string().nullable(),
  default_venue_address: z.string().nullable(),
  default_venue_lat: z.coerce.number().nullable(),
  default_venue_lng: z.coerce.number().nullable(),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  rules_ar: z.string().nullable(),
  rules_en: z.string().nullable(),
  max_teams: z.number().int().positive().nullable(),
  team_size: z.number().int().positive().nullable(),
  allow_free_agent: z.boolean(),
  format: z.enum(["team", "solo", "1v1"]),
  gender_division: genderDivisionSchema,
  registration_policy: registrationPolicySchema,
  season_year: z.number().int().min(2026).max(2100),
}).strip();

export const athleteMatchSchema = matchSummarySchema.extend({
  round: z.number().int().positive(),
  match_order: z.number().int().positive(),
  group_id: uuidSchema.nullable(),
  score_a: z.string().nullable(),
  score_b: z.string().nullable(),
  match_stats: z.record(z.string(), z.unknown()).or(z.array(z.unknown())).nullable().transform((value) => value ?? {}),
  team_a: athleteTeamSchema.nullable().optional(),
  team_b: athleteTeamSchema.nullable().optional(),
  sport: athleteSportSchema.nullable().optional(),
  tournament: athleteTournamentSchema.nullable().optional(),
}).passthrough();

export const matchEventSchema = z.object({
  id: uuidSchema,
  match_id: uuidSchema,
  event_type: z.string().min(1),
  minute: z.number().int().nullable(),
  note: z.string().nullable(),
  team_id: uuidSchema.nullable(),
  user_id: uuidSchema.nullable(),
  team: athleteTeamSchema.nullable().optional(),
}).passthrough();

export const lineupEntrySchema = z.object({
  id: uuidSchema,
  match_id: uuidSchema,
  team_id: uuidSchema,
  participant_id: uuidSchema,
  user_id: uuidSchema,
  role: z.enum(["starter", "substitute", "coach", "manager"]),
  position: z.string().nullable(),
  shirt_number: z.number().int().nullable(),
  is_captain: z.boolean(),
}).strict();

export const publicLineupEntrySchema = lineupEntrySchema.extend({
  display_name_ar: z.string().nullable(),
  display_name_en: z.string().nullable(),
  avatar_url: z.string().url().nullable(),
});

export const publishedLineupSchema = z.object({
  match_id: uuidSchema,
  team_id: uuidSchema,
  published_at: isoTimestampSchema,
  version: z.number().int().nonnegative(),
  entries: z.array(publicLineupEntrySchema),
}).strict().superRefine((lineup, context) => {
  lineup.entries.forEach((entry, index) => {
    if (entry.match_id !== lineup.match_id || entry.team_id !== lineup.team_id) context.addIssue({ code: z.ZodIssueCode.custom, path: ["entries", index], message: "Lineup entry belongs to another match or team" });
  });
});

export const tournamentStageSchema = z.enum([
  "league", "group", "play_in", "round_of_32", "round_of_16",
  "quarterfinal", "semifinal", "final", "manual",
]);

const fixtureTeamSnapshotSchema = z.object({
  team_id: uuidSchema,
  entry_kind: z.enum(["team", "individual"]),
  pot: z.number().int().positive().nullable(),
  group_id: uuidSchema.nullable(),
  team_version: z.number().int().nonnegative(),
  roster_hash: z.string().min(1),
}).strict();

const fixtureMatchSchema = z.object({
  fixture_key: z.string().trim().min(1).max(120),
  order: z.number().int().positive(),
  home_team_id: uuidSchema.optional(),
  away_team_id: uuidSchema.optional(),
  source_a_key: z.string().trim().min(1).max(120).optional(),
  source_b_key: z.string().trim().min(1).max(120).optional(),
  best_of: z.number().int().positive().max(15),
}).strict().superRefine((match, context) => {
  if (match.home_team_id && match.away_team_id && match.home_team_id === match.away_team_id) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "A team cannot play itself" });
  }
  if (Boolean(match.home_team_id) === Boolean(match.source_a_key)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Exactly one home source is required" });
  }
  if (Boolean(match.away_team_id) === Boolean(match.source_b_key)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Exactly one away source is required" });
  }
});

export const fixtureManifestSchema = z.object({
  schema_version: z.literal(1),
  stage: tournamentStageSchema,
  algorithm: z.string().trim().min(1).max(120),
  source_standings_revision: z.string().nullable(),
  team_snapshot: z.array(fixtureTeamSnapshotSchema).min(2),
  rounds: z.array(z.object({
    round: z.number().int().positive(),
    matches: z.array(fixtureMatchSchema).min(1),
  }).strict()).min(1),
}).strict();

export const fixtureDrawSchema = z.object({
  id: uuidSchema,
  tournament_id: uuidSchema,
  revision: z.number().int().positive(),
  idempotency_key: uuidSchema,
  algorithm_version: z.string().min(1),
  random_seed: z.string(),
  team_snapshot_hash: z.string().min(1),
  source_standings_revision: z.string().nullable(),
  fixture_manifest: fixtureManifestSchema,
  fairness_summary: z.record(z.string(), z.unknown()),
  status: z.enum(["draft", "published", "superseded"]),
  created_at: isoTimestampSchema,
}).passthrough();

export const standingRowSchema = z.object({
  tournament_id: uuidSchema,
  group_id: uuidSchema.nullable(),
  team_id: uuidSchema,
  rank: z.number().int().positive(),
  played: z.number().int().nonnegative(),
  won: z.number().int().nonnegative(),
  drawn: z.number().int().nonnegative(),
  lost: z.number().int().nonnegative(),
  competition_points: z.coerce.number(),
  scored: z.number().int().nonnegative(),
  conceded: z.number().int().nonnegative(),
  difference: z.number().int(),
  metrics: z.record(z.string(), z.unknown()),
  qualification_band: z.string().nullable(),
  tie_status: z.enum(["resolved", "requires_lot"]),
  tie_reason: z.string().nullable(),
  standings_revision: z.string().min(1),
}).strict();

export const teamRoleSchema = z.enum(["starter", "substitute", "coach", "manager"]);
export const registrationModeSchema = z.enum(["free_agent", "individual"]);
export const footballRosterRoleSchema = z.enum(["player", "coach", "manager"]);
export const footballPositionSchema = z.enum(FOOTBALL_POSITION_CODES);
const savedFootballPositionSchema = z.string().nullable().transform((value) => {
  const parsed = footballPositionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
});

export const participantSchema = z.object({
  id: uuidSchema,
  tournament_id: uuidSchema,
  user_id: uuidSchema,
  team_id: uuidSchema.nullable(),
  is_free_agent: z.boolean(),
  team_role: teamRoleSchema.nullable(),
  position: z.string().nullable(),
  registered_at: isoTimestampSchema,
}).passthrough();

export const tournamentTeamSchema = z.object({
  id: uuidSchema,
  tournament_id: uuidSchema,
  name: z.string().min(1),
  crest_url: z.string().nullable(),
  club_code: z.string().nullable(),
  captain_user_id: uuidSchema.nullable(),
  owner_user_id: uuidSchema,
  entry_kind: z.enum(["team", "individual"]),
  is_locked: z.boolean(),
  pot: z.number().int().nullable(),
  seed: z.number().int().nullable(),
  version: z.number().int().nonnegative(),
  created_at: isoTimestampSchema,
}).passthrough();

export const teamInviteSchema = z.object({
  id: uuidSchema,
  tournament_id: uuidSchema,
  team_id: uuidSchema,
  player_id: uuidSchema,
  invited_by: uuidSchema,
  requested_role: teamRoleSchema,
  requested_position: z.string().nullable(),
  message: z.string().nullable(),
  status: z.enum(["pending", "accepted", "declined", "cancelled"]),
  created_at: isoTimestampSchema,
  responded_at: isoTimestampSchema.nullable(),
}).passthrough();

export const registrationStateSchema = z.object({
  registered: z.boolean(),
  participant_id: uuidSchema.nullable(),
  mode: z.enum(["free_agent", "team", "individual"]).nullable(),
  team_id: uuidSchema.nullable(),
  managed_team_id: uuidSchema.nullable(),
  gender_division: genderDivisionSchema,
  registration_policy: registrationPolicySchema,
  eligible: z.boolean(),
  allowed_actions: z.array(registrationActionSchema),
  blocking_codes: z.array(z.string().min(1)),
  primary_blocking_code: z.string().nullable(),
}).strict();

export const freeAgentMarketplaceRowSchema = z.object({
  participant_id: uuidSchema,
  athlete_id: uuidSchema,
  user_id: uuidSchema,
  full_name_ar: z.string().nullable(),
  full_name_en: z.string().nullable(),
  avatar_url: z.string().nullable(),
  position: z.string().nullable(),
  secondary_position: z.string().nullable(),
  skill_level: z.number().int().nullable(),
  years_playing: z.number().int().nullable(),
  preferred_side: z.string().nullable(),
  availability: z.array(z.string()).nullable(),
  bio: z.string().nullable(),
  endorsement_count: z.number().int().nonnegative(),
  pending_invite_status: z.string().nullable(),
}).strict();

export const footballRosterCandidateSchema = z.object({
  athlete_id: uuidSchema,
  user_id: uuidSchema.nullable(),
  full_name_ar: z.string().nullable(),
  full_name_en: z.string().nullable(),
  avatar_url: z.string().nullable(),
  activated: z.boolean(),
  position: savedFootballPositionSchema,
  secondary_position: savedFootballPositionSchema,
  availability_status: z.enum(["available", "registered", "reserved"]),
}).strict();

export const tournamentRosterMemberSchema = z.object({
  entry_kind: z.enum(["participant", "reservation"]),
  entry_id: uuidSchema,
  athlete_id: uuidSchema,
  user_id: uuidSchema.nullable(),
  tournament_id: uuidSchema,
  team_id: uuidSchema,
  full_name_ar: z.string().nullable(),
  full_name_en: z.string().nullable(),
  avatar_url: z.string().nullable(),
  team_role: teamRoleSchema,
  position: footballPositionSchema.nullable(),
  activation_status: z.enum(["active", "pending", "conflict"]),
  rostered_at: isoTimestampSchema,
}).strict().superRefine((member, context) => {
  const playing = member.team_role === "starter" || member.team_role === "substitute";
  if (playing && member.position === null) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["position"], message: "Football players require a position" });
  }
  if (!playing && member.position !== null) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["position"], message: "Football staff cannot have a position" });
  }
});

const footballRosterCountsSchema = z.object({
  players: z.number().int().nonnegative(),
  coaches: z.number().int().nonnegative(),
  managers: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  inactive: z.number().int().nonnegative(),
  goalkeepers: z.number().int().nonnegative().optional(),
}).strict();

const footballRosterMutationTeamSchema = z.object({
  id: uuidSchema,
  owner_user_id: uuidSchema,
  captain_user_id: uuidSchema.nullable().optional(),
  version: z.number().int().nonnegative(),
}).strict();

const footballRosterMutationEntrySchema = z.object({
  entry_kind: z.enum(["participant", "reservation"]),
  entry_id: uuidSchema,
  athlete_id: uuidSchema,
  team_role: teamRoleSchema,
  position: footballPositionSchema.nullable(),
}).strict();

const footballRosterMutationRemovedSchema = z.object({
  member_kind: z.enum(["participant", "reservation"]),
  member_id: uuidSchema,
  user_id: uuidSchema.nullable(),
  team_role: teamRoleSchema,
  position: footballPositionSchema.nullable(),
}).strict();

export const footballRosterMutationResultSchema = z.object({
  team: footballRosterMutationTeamSchema,
  roster: z.array(tournamentRosterMemberSchema),
  counts: footballRosterCountsSchema,
  entry: footballRosterMutationEntrySchema.optional(),
  removed: footballRosterMutationRemovedSchema.optional(),
}).strict();

export const teamCandidateSchema = z.object({
  user_id: uuidSchema,
  full_name_ar: z.string().nullable(),
  full_name_en: z.string().nullable(),
  avatar_url: z.string().nullable(),
  position: z.string().nullable(),
  secondary_position: z.string().nullable(),
  is_registered: z.boolean(),
  pending_invite: z.boolean(),
  in_other_team: z.boolean().default(false),
}).strict();

export const readinessItemSchema = z.object({
  code: z.string().min(1),
  severity: z.enum(["blocker", "warning", "info"]),
  entity_type: z.string().min(1),
  entity_id: uuidSchema.nullable(),
  details: z.record(z.string(), z.unknown()),
}).strict();

export const adminTournamentSchema = tournamentSummarySchema.extend({
  registration_open: z.boolean(),
  registration_deadline: isoTimestampSchema.nullable(),
  roster_locked: z.boolean(),
  format: z.enum(["team", "solo", "1v1"]),
  format_meta: z.record(z.string(), z.unknown()),
  max_teams: z.number().int().positive().nullable(),
  team_size: z.number().int().positive().nullable(),
  squad_min: z.number().int().nonnegative().nullable(),
  squad_max: z.number().int().positive().nullable(),
  sport_id: uuidSchema.nullable(),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  fixture_revision: z.number().int().nonnegative(),
  ranking_revision: z.number().int().nonnegative(),
  default_venue: z.string().nullable(),
  default_venue_address: z.string().nullable(),
  default_venue_lat: z.coerce.number().nullable(),
  default_venue_lng: z.coerce.number().nullable(),
  gender_division: genderDivisionSchema,
  registration_policy: registrationPolicySchema,
  season_year: z.number().int().min(2026).max(2100),
}).passthrough();

export const adminParticipantSchema = participantSchema.extend({
  full_name_ar: z.string().nullable(),
  full_name_en: z.string().nullable(),
  avatar_url: z.string().nullable(),
}).passthrough();

export const adminGroupSchema = z.object({
  id: uuidSchema,
  tournament_id: uuidSchema,
  name: z.string().min(1),
  sort_order: z.number().int().nonnegative(),
  team_ids: z.array(uuidSchema),
}).passthrough();

export const resultDescriptorSchema = z.object({
  kind: z.enum(["aggregate", "sets"]),
  best_of: z.number().int().positive().nullable(),
  allows_draw: z.boolean(),
  allows_penalties: z.boolean(),
  allows_walkover: z.boolean(),
  allows_admin_decision: z.boolean(),
  can_submit: z.boolean(),
  can_correct: z.boolean(),
  can_rollback: z.boolean(),
}).strict();

export const adminMatchSchema = matchSummarySchema.extend({
  round: z.number().int().positive(),
  match_order: z.number().int().positive(),
  group_id: uuidSchema.nullable(),
  best_of: z.number().int().positive().nullable(),
  fixture_draw_id: uuidSchema.nullable(),
  fixture_key: z.string().nullable(),
  source_a_match_id: uuidSchema.nullable(),
  source_b_match_id: uuidSchema.nullable(),
  status_reason: z.string().nullable(),
  allowed_transitions: z.array(matchStatusSchema),
  result_descriptor: resultDescriptorSchema,
  dependencies: z.object({
    dependent_count: z.number().int().nonnegative(),
    dependent_started: z.boolean(),
    can_delete: z.boolean(),
  }).strict(),
  operations: z.object({
    can_edit_logistics: z.boolean(),
    can_publish_lineup: z.boolean(),
    can_edit_events: z.boolean(),
  }).strict(),
  events: z.array(z.record(z.string(), z.unknown())),
  lineups: z.array(z.record(z.string(), z.unknown())),
}).passthrough();

export const adminWorkspaceCapabilitiesSchema = z.object({
  groups: z.boolean(),
  pots: z.boolean(),
  automatic_draw: z.boolean(),
  manual_fixtures: z.boolean(),
  ranked_event: z.boolean(),
  can_update_settings: z.boolean(),
  can_start: z.boolean(),
  can_finalize: z.boolean(),
}).strict();

export const adminTournamentWorkspaceSchema = z.object({
  tournament: adminTournamentSchema,
  capabilities: adminWorkspaceCapabilitiesSchema,
  teams: z.array(tournamentTeamSchema),
  participants: z.array(adminParticipantSchema),
  pending_invites: z.number().int().nonnegative(),
  unassigned_free_agents: z.number().int().nonnegative(),
  readiness: z.array(readinessItemSchema),
  groups: z.array(adminGroupSchema),
  fixture_draws: z.array(fixtureDrawSchema),
  matches: z.array(adminMatchSchema),
  standings: z.array(standingRowSchema),
  rankings: z.array(z.record(z.string(), z.unknown())),
}).strict();

export type MatchStatus = z.infer<typeof matchStatusSchema>;
export type MatchResultPayload = z.infer<typeof matchResultPayloadSchema>;
export type MatchSummary = z.infer<typeof matchSummarySchema>;
export type TournamentSummary = z.infer<typeof tournamentSummarySchema>;
export type AthleteTournament = z.infer<typeof athleteTournamentSchema>;
export type AthleteMatch = z.infer<typeof athleteMatchSchema>;
export type MatchEvent = z.infer<typeof matchEventSchema>;
export type LineupEntry = z.infer<typeof lineupEntrySchema>;
export type PublicLineupEntry = z.infer<typeof publicLineupEntrySchema>;
export type PublishedLineup = z.infer<typeof publishedLineupSchema>;
export type TournamentStage = z.infer<typeof tournamentStageSchema>;
export type RuleCode = z.infer<typeof ruleCodeSchema>;
export type FixtureManifest = z.infer<typeof fixtureManifestSchema>;
export type FixtureDraw = z.infer<typeof fixtureDrawSchema>;
export type TournamentDetails = TournamentSummary & { matches: MatchSummary[] };
export type MatchDetails = AthleteMatch & { lineups: PublishedLineup[]; events: MatchEvent[] };
export type AdminMatchWorkspace = z.infer<typeof adminTournamentWorkspaceSchema>;
export type StandingRow = {
  tournamentId: string;
  groupId: string | null;
  teamId: string;
  rank: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  competitionPoints: number;
  scored: number;
  conceded: number;
  difference: number;
  metrics: Record<string, unknown>;
  qualificationBand: string | null;
  tieStatus: "resolved" | "requires_lot";
  tieReason: string | null;
  standingsRevision: string;
};
export type TeamRole = z.infer<typeof teamRoleSchema>;
export type GenderDivision = z.infer<typeof genderDivisionSchema>;
export type RegistrationPolicy = z.infer<typeof registrationPolicySchema>;
export type SportRegistrationCapability = z.infer<typeof sportRegistrationCapabilitySchema>;
export type RegistrationAction = z.infer<typeof registrationActionSchema>;
export type RegistrationMode = z.infer<typeof registrationModeSchema>;
export type TournamentParticipant = z.infer<typeof participantSchema>;
export type TournamentTeam = z.infer<typeof tournamentTeamSchema>;
export type TeamInvite = z.infer<typeof teamInviteSchema>;
export type RegistrationState = {
  registered: boolean;
  participantId: string | null;
  mode: "free_agent" | "team" | "individual" | null;
  teamId: string | null;
  managedTeamId: string | null;
  genderDivision: GenderDivision;
  registrationPolicy: RegistrationPolicy;
  eligible: boolean;
  allowedActions: RegistrationAction[];
  blockingCodes: import("./errors").TournamentErrorCode[];
  primaryBlockingCode: import("./errors").TournamentErrorCode | null;
};
export type FreeAgentMarketplaceRow = {
  participantId: string; athleteId: string; userId: string; fullNameAr: string | null; fullNameEn: string | null;
  avatarUrl: string | null; position: string | null; secondaryPosition: string | null;
  skillLevel: number | null; yearsPlaying: number | null; preferredSide: string | null;
  availability: string[] | null; bio: string | null; endorsementCount: number; pendingInviteStatus: string | null;
};
export type TeamCandidate = z.infer<typeof teamCandidateSchema>;
export type FootballRosterCandidate = z.infer<typeof footballRosterCandidateSchema>;
export type TournamentRosterMember = z.infer<typeof tournamentRosterMemberSchema>;
export type FootballRosterMutationResult = z.infer<typeof footballRosterMutationResultSchema>;
export type ReadinessItem = z.infer<typeof readinessItemSchema>;

export const parseUuid = (value: unknown) => uuidSchema.parse(value);
export const parseIsoTimestamp = (value: unknown) => isoTimestampSchema.parse(value);
