import { describe, expect, it } from "vitest";
import {
  fetchMatchDetails,
  fetchMatchFeed,
  fetchTournamentAwards,
  fetchTournamentDetails,
  fetchTournamentMatches,
  fetchTournamentTeams,
  fetchCaptainTeams,
  fetchTournaments,
  type QueryClient,
} from "./queries";
import { tournamentKeys } from "./queryKeys";

const tournament = {
  id: "11111111-1111-4111-8111-111111111111",
  name_ar: "بطولة",
  name_en: "Tournament",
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
  gender_division: "male",
  registration_policy: "team_or_free_agent",
  season_year: 2026,
  sport: null,
};

const match = {
  id: "22222222-2222-4222-8222-222222222222",
  tournament_id: tournament.id,
  status: "scheduled",
  stage: "manual",
  version: 0,
  result_revision: 0,
  result_payload: null,
  scheduled_at: null,
  venue: null,
  venue_address: null,
  venue_lat: null,
  venue_lng: null,
  notes: null,
  participant_a_id: null,
  participant_b_id: null,
  winner_id: null,
  is_live: false,
  minute: null,
  current_period: null,
  round: 1,
  match_order: 1,
  group_id: null,
  score_a: null,
  score_b: null,
  match_stats: null,
  sport: null,
  tournament,
  team_a: null,
  team_b: null,
};

class RecordingBuilder {
  constructor(
    private readonly table: string,
    private readonly rows: unknown,
    private readonly selections: Array<{ table: string; columns: string }>,
  ) {}

  select(columns = "*") {
    this.selections.push({ table: this.table, columns });
    return this;
  }
  eq() { return this; }
  order() { return this; }
  single() {
    const data = Array.isArray(this.rows) ? this.rows[0] : this.rows;
    return Promise.resolve({ data, error: null });
  }
  then<TResult1 = { data: unknown; error: unknown }>(
    onfulfilled?: ((value: { data: unknown; error: unknown }) => TResult1 | PromiseLike<TResult1>) | null,
  ): Promise<TResult1> {
    return Promise.resolve({ data: this.rows, error: null }).then(onfulfilled ?? undefined);
  }
}

function recordingClient() {
  const selections: Array<{ table: string; columns: string }> = [];
  const rows: Record<string, unknown> = {
    tournaments: [tournament],
    tournament_matches: [match],
    tournament_awards: [{
      id: "33333333-3333-4333-8333-333333333333",
      award_type: "champion",
      team: { name: "Falcons" },
      label_en: "SECRET CASH REWARD",
      label_ar: "جائزة نقدية سرية",
      note: "must not be selected",
    }],
    match_events: [],
    published_match_lineups: [],
    match_lineup_publications: [],
    tournament_teams: [{
      id: "44444444-4444-4444-8444-444444444444",
      tournament_id: tournament.id,
      name: "Titans XI",
      crest_url: null,
      club_code: null,
      captain_user_id: null,
      owner_user_id: "55555555-5555-4555-8555-555555555555",
      entry_kind: "team",
      is_locked: false,
      pot: null,
      seed: null,
      version: 1,
      created_at: "2026-07-18T12:00:00Z",
    }],
  };
  const client = {
    from(table: string) {
      return new RecordingBuilder(table, rows[table] ?? [], selections);
    },
  } as unknown as QueryClient;
  return { client, selections };
}

describe("athlete tournament query projections", () => {
  it("never requests wildcard tournament data or free-form award copy", async () => {
    const { client, selections } = recordingClient();

    await fetchTournaments(client);
    await fetchTournamentDetails(client, tournament.id);
    await fetchTournamentMatches(client, tournament.id);
    await fetchMatchFeed(client);
    await fetchMatchDetails(client, match.id);
    const awards = await fetchTournamentAwards(client, tournament.id);

    expect(selections.length).toBeGreaterThan(0);
    for (const { columns } of selections) {
      expect(columns).not.toMatch(/(^|[(,])\s*\*\s*(?=[,)\s]|$)/);
      expect(columns).not.toContain("tournaments(*)");
      expect(columns).not.toMatch(/prize|reward/i);
    }

    const awardSelection = selections.find(({ table }) => table === "tournament_awards")?.columns;
    expect(awardSelection).toBe("id,award_type,team:tournament_teams(name)");
    expect(awardSelection).not.toMatch(/label|note|reward/i);
    expect(awards).toEqual([{
      id: "33333333-3333-4333-8333-333333333333",
      award_type: "champion",
      team: { name: "Falcons" },
    }]);
  });

  it("selects durable owner identity in every full team projection", async () => {
    const { client, selections } = recordingClient();

    await fetchTournamentTeams(client, tournament.id);
    await fetchCaptainTeams(client, tournament.id, "55555555-5555-4555-8555-555555555555");

    const teamSelections = selections.filter(({ table }) => table === "tournament_teams");
    expect(teamSelections).toHaveLength(2);
    for (const { columns } of teamSelections) expect(columns.split(",")).toContain("owner_user_id");
  });

  it("separates roster, candidate-search, registration, and marketplace caches", () => {
    expect(tournamentKeys.roster(tournament.id)).toEqual(["tournaments", tournament.id, "roster"]);
    expect(tournamentKeys.footballRosterCandidates(tournament.id, "Ali", null, 20)).toEqual([
      "tournaments", tournament.id, "football-roster-candidates", "Ali", null, 20,
    ]);
    expect(tournamentKeys.roster(tournament.id)).not.toEqual(tournamentKeys.registration(tournament.id));
    expect(tournamentKeys.roster(tournament.id)).not.toEqual(tournamentKeys.freeAgents(tournament.id));
  });

  it("does not alias Football candidate pages with different normalized sizes", () => {
    const twenty = tournamentKeys.footballRosterCandidates(tournament.id, "Ali", null, 20);
    const fifty = tournamentKeys.footballRosterCandidates(tournament.id, "Ali", null, 50);

    expect(twenty).not.toEqual(fifty);
    expect(tournamentKeys.footballRosterCandidates(tournament.id, "Ali", null, 20.9)).toEqual(twenty);
    expect(tournamentKeys.footballRosterCandidates(tournament.id, "Ali", null, Number.NaN)).toEqual(twenty);
  });
});
