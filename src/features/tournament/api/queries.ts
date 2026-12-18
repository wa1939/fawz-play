import { z } from "zod";
import { athleteMatchSchema, athleteTournamentSchema, matchEventSchema, participantSchema, publicLineupEntrySchema, publishedLineupSchema, teamInviteSchema, tournamentTeamSchema, uuidSchema } from "./contracts";
import { toTournamentError } from "./errors";

type QueryBuilder = {
  select(columns?: string): QueryBuilder;
  eq(column: string, value: unknown): QueryBuilder;
  order(column: string, options?: unknown): QueryBuilder;
  single(): Promise<{ data: unknown; error: unknown }>;
  then<TResult1 = { data: unknown; error: unknown }>(onfulfilled?: ((value: { data: unknown; error: unknown }) => TResult1 | PromiseLike<TResult1>) | null): Promise<TResult1>;
};
export type QueryClient = { from(table: string): QueryBuilder };

async function unwrap(result: Promise<{ data: unknown; error: unknown }>) {
  const { data, error } = await result;
  if (error) throw toTournamentError(error);
  return data;
}

const publishedLineupRowSchema = z.object({
  id: uuidSchema, match_id: uuidSchema, team_id: uuidSchema, participant_id: uuidSchema, user_id: uuidSchema,
  role: z.enum(["starter", "substitute", "coach", "manager"]), position: z.string().nullable(), shirt_number: z.number().int().nullable(), is_captain: z.boolean(),
  display_name_ar: z.string().nullable(), display_name_en: z.string().nullable(), avatar_url: z.string().nullable(), published_at: z.string(), version: z.number().int(),
});

const athleteTournamentColumns = [
  "id", "name_ar", "name_en", "status", "rules_code", "rules_version", "version",
  "registration_open", "registration_deadline", "roster_locked", "default_venue",
  "default_venue_address", "default_venue_lat", "default_venue_lng", "starts_on", "ends_on",
  "description_ar", "description_en", "rules_ar", "rules_en", "max_teams", "team_size",
  "allow_free_agent", "format", "gender_division", "registration_policy", "season_year",
].join(",");
const athleteSportRelation = "sport:sports(id,key,name_ar,name_en)";
const athleteTournamentSelection = `${athleteTournamentColumns},${athleteSportRelation}`;
const athleteMatchColumns = [
  "id", "tournament_id", "status", "stage", "version", "result_revision", "result_payload",
  "scheduled_at", "scheduled_end_at", "venue", "venue_address", "venue_lat", "venue_lng", "notes",
  "participant_a_id", "participant_b_id", "winner_id", "is_live", "minute", "current_period",
  "round", "match_order", "group_id", "score_a", "score_b", "match_stats",
].join(",");
const athleteTeamRelations = [
  "team_a:tournament_teams!tournament_matches_participant_a_id_fkey(id,name,crest_url)",
  "team_b:tournament_teams!tournament_matches_participant_b_id_fkey(id,name,crest_url)",
].join(",");
const athleteMatchSelection = `${athleteMatchColumns},${athleteSportRelation},${athleteTeamRelations}`;
const tournamentTeamSelection = "id,tournament_id,name,crest_url,club_code,captain_user_id,owner_user_id,entry_kind,is_locked,pot,seed,version,created_at";

const podiumAwardSchema = z.object({
  id: uuidSchema,
  award_type: z.string().min(1),
  team: z.object({ name: z.string().nullable() }).nullable().optional(),
}).strip();

export type AthletePodiumAward = {
  id: string;
  award_type: string;
  team?: { name: string | null } | null;
};

export function normalizePublishedLineupEntry(value: unknown) {
  const { published_at: _publishedAt, version: _version, ...entry } = publishedLineupRowSchema.parse(value);
  return publicLineupEntrySchema.parse(entry);
}

export async function fetchTournaments(client: QueryClient) {
  const data = await unwrap(client.from("tournaments").select(athleteTournamentSelection).order("starts_on") as unknown as Promise<{ data: unknown; error: unknown }>);
  return athleteTournamentSchema.array().parse(data);
}

export async function fetchTournamentDetails(client: QueryClient, tournamentId: string) {
  return athleteTournamentSchema.parse(await unwrap(client.from("tournaments").select(athleteTournamentSelection).eq("id", uuidSchema.parse(tournamentId)).single()));
}

export async function fetchTournamentMatches(client: QueryClient, tournamentId: string) {
  const data = await unwrap(client.from("tournament_matches").select(athleteMatchSelection).eq("tournament_id", uuidSchema.parse(tournamentId)).order("match_order") as unknown as Promise<{ data: unknown; error: unknown }>);
  return athleteMatchSchema.array().parse(data);
}

export async function fetchMatchFeed(client: QueryClient) {
  const data = await unwrap(client.from("tournament_matches").select(`${athleteMatchSelection},tournament:tournaments(${athleteTournamentSelection})`).order("scheduled_at", { ascending: true, nullsFirst: false }) as unknown as Promise<{ data: unknown; error: unknown }>);
  return athleteMatchSchema.array().parse(data);
}

export async function fetchTournamentTeams(client: QueryClient, tournamentId: string) {
  return tournamentTeamSchema.array().parse(await unwrap(client.from("tournament_teams").select(tournamentTeamSelection).eq("tournament_id", uuidSchema.parse(tournamentId)).order("name") as unknown as Promise<{ data: unknown; error: unknown }>));
}

export async function fetchTournamentParticipants(client: QueryClient, tournamentId: string) {
  return participantSchema.array().parse(await unwrap(client.from("tournament_participants").select("id,tournament_id,user_id,team_id,is_free_agent,team_role,position,registered_at").eq("tournament_id", uuidSchema.parse(tournamentId)).order("registered_at") as unknown as Promise<{ data: unknown; error: unknown }>));
}

export async function fetchMyTeamIds(client: QueryClient, userId: string) {
  const rows = z.array(z.object({ team_id: uuidSchema.nullable() }).passthrough()).parse(await unwrap(client.from("tournament_participants").select("team_id").eq("user_id", uuidSchema.parse(userId)) as unknown as Promise<{ data: unknown; error: unknown }>));
  return rows.flatMap((row) => row.team_id ? [row.team_id] : []);
}

export async function fetchCaptainTeams(client: QueryClient, tournamentId: string, userId: string) {
  return tournamentTeamSchema.array().parse(await unwrap(client.from("tournament_teams").select(tournamentTeamSelection).eq("tournament_id", uuidSchema.parse(tournamentId)).eq("captain_user_id", uuidSchema.parse(userId)).order("name") as unknown as Promise<{ data: unknown; error: unknown }>));
}

export async function fetchTournamentAwards(client: QueryClient, tournamentId: string): Promise<AthletePodiumAward[]> {
  const data = await unwrap(client.from("tournament_awards")
    .select("id,award_type,team:tournament_teams(name)")
    .eq("tournament_id", uuidSchema.parse(tournamentId)) as unknown as Promise<{ data: unknown; error: unknown }>);
  return podiumAwardSchema.array().parse(data) as AthletePodiumAward[];
}

export async function fetchMatchDetails(client: QueryClient, matchId: string) {
  const id = uuidSchema.parse(matchId);
  const [matchValue, eventValue, lineupValue, publicationValue] = await Promise.all([
    unwrap(client.from("tournament_matches").select(`${athleteMatchSelection},tournament:tournaments(${athleteTournamentSelection})`).eq("id", id).single()),
    unwrap(client.from("match_events").select("id,match_id,event_type,minute,note,team_id,user_id,team:tournament_teams(id,name,crest_url)").eq("match_id", id).order("minute", { ascending: false }) as unknown as Promise<{ data: unknown; error: unknown }>),
    unwrap(client.from("published_match_lineups").select("id,match_id,team_id,participant_id,user_id,role,position,shirt_number,is_captain,display_name_ar,display_name_en,avatar_url,published_at,version").eq("match_id", id).order("team_id") as unknown as Promise<{ data: unknown; error: unknown }>),
    unwrap(client.from("match_lineup_publications").select("match_id,team_id,published_at,version").eq("match_id", id).order("team_id") as unknown as Promise<{ data: unknown; error: unknown }>),
  ]);
  const match = athleteMatchSchema.parse(matchValue);
  const events = matchEventSchema.array().parse(eventValue);
  const rows = z.array(publishedLineupRowSchema).parse(lineupValue);
  const grouped = new Map<string, typeof rows>();
  rows.forEach((row) => grouped.set(row.team_id, [...(grouped.get(row.team_id) ?? []), row]));
  const publications = z.array(z.object({ match_id: uuidSchema, team_id: uuidSchema, published_at: z.string(), version: z.number().int() })).parse(publicationValue);
  const lineups = publications.map((publication) => publishedLineupSchema.parse({
    match_id: id, team_id: publication.team_id, published_at: publication.published_at, version: publication.version,
    entries: (grouped.get(publication.team_id) ?? []).map(normalizePublishedLineupEntry),
  }));
  return { ...match, events, lineups };
}

export { fetchStandings } from "./standingsQueries";
export const fetchStoredRankings = (client: QueryClient, tournamentId: string) => unwrap(client.from("tournament_rankings").select("id,tournament_id,team_id,rank,revision,metrics,resolution_reason,acted_by,created_at").eq("tournament_id", tournamentId) as unknown as Promise<{ data: unknown; error: unknown }>);
export { fetchAdminTournamentWorkspace, fetchFootballRosterCandidates, fetchFreeAgentMarketplace, fetchRegistrationState, fetchTournamentReadiness, fetchTournamentRoster } from "./registrationQueries";
export const fetchTeamInvites = async (client: QueryClient, tournamentId: string, playerId?: string) => {
  let query = client.from("team_invites").select("id,tournament_id,team_id,player_id,invited_by,requested_role,requested_position,message,status,created_at,responded_at").eq("tournament_id", uuidSchema.parse(tournamentId));
  if (playerId) query = query.eq("player_id", uuidSchema.parse(playerId));
  return teamInviteSchema.array().parse(await unwrap(query as unknown as Promise<{ data: unknown; error: unknown }>));
};
export { fetchAdminTournamentWorkspace as fetchAdminMatchWorkspace } from "./registrationQueries";
