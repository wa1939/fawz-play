import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminTournamentWorkspace } from "./AdminTournamentWorkspace";

const state = vi.hoisted(() => ({ workspace: {} as Record<string, any> }));
const rpc = vi.hoisted(() => vi.fn());
const tournamentId = "10000000-0000-4000-8000-000000000001";
const teamId = "20000000-0000-4000-8000-000000000001";

const baseWorkspace = () => ({
  tournament: {
    id: tournamentId, name_ar: null, name_en: "Company Cup", gender_division: "female",
    registration_policy: "team_only", version: 1, status: "upcoming", registration_open: false,
    registration_deadline: null, roster_locked: false, starts_on: null, ends_on: null,
    default_venue: null, default_venue_address: null, rules_code: "football_balanced_league_playoffs",
  },
  teams: [], participants: [], matches: [], standings: [], readiness: [], unassigned_free_agents: 7, pending_invites: 0,
  capabilities: {
    groups: false, pots: true, automatic_draw: true, manual_fixtures: true, ranked_event: false,
    can_update_settings: false, can_start: false, can_finalize: false,
  },
});

const participant = (index: number, role: "starter" | "substitute" | "coach" | "manager") => ({
  id: `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  tournament_id: tournamentId,
  user_id: `40000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  team_id: teamId,
  is_free_agent: false,
  team_role: role,
  position: role === "starter" || role === "substitute" ? "DF" : null,
  registered_at: "2026-07-17T00:00:00Z",
  full_name_ar: null,
  full_name_en: role === "coach" ? "Coach One" : role === "manager" ? "Manager One" : `Player ${index}`,
  avatar_url: null,
});

const freeAgent = (index: number) => ({
  ...participant(index, "substitute"),
  team_id: null,
  is_free_agent: true,
  team_role: null,
  position: "DF",
  full_name_en: `Free Player ${index}`,
});

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ lang: "en", t: (_ar: string, en: string) => en }) }));
vi.mock("./useAdminMatchWorkspace", () => ({ useAdminMatchWorkspace: () => ({ data: state.workspace, isPending: false, isError: false, refetch: vi.fn() }) }));
vi.mock("./FixtureControls", () => ({ FixtureControls: () => null }));
vi.mock("./MatchOperationsPanel", () => ({ MatchOperationsPanel: () => null }));
vi.mock("./TournamentReadinessPanel", () => ({ TournamentReadinessPanel: () => null }));
vi.mock("./RankingControls", () => ({ RankedEventEditor: () => null, TiebreakResolution: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

function renderWorkspace(props: { sportName?: string; sportKey?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminTournamentWorkspace tournamentId={tournamentId} {...props} />
    </QueryClientProvider>,
  );
}

describe("AdminTournamentWorkspace identity and roster presentation", () => {
  beforeEach(() => {
    state.workspace = baseWorkspace();
    rpc.mockReset();
  });

  it("shows sport, division and registration policy before operations", () => {
    renderWorkspace({ sportName: "Football", sportKey: "football" });
    expect(screen.getByText("Football")).toBeInTheDocument();
    expect(screen.getByText("Women")).toBeInTheDocument();
    expect(screen.getByText("team only")).toBeInTheDocument();
  });

  it("shows exact Football player, coach and manager counts on each team", async () => {
    const user = userEvent.setup();
    state.workspace.teams = [{ id: teamId, name: "Titans XI", club_code: "ENG", is_locked: false, pot: 1 }];
    state.workspace.participants = [
      ...Array.from({ length: 11 }, (_, index) => participant(index + 1, "starter")),
      ...Array.from({ length: 3 }, (_, index) => participant(index + 12, "substitute")),
      participant(15, "coach"),
      participant(16, "manager"),
    ];
    renderWorkspace({ sportName: "Football", sportKey: "football" });

    await user.click(screen.getByRole("tab", { name: "Teams" }));

    expect(screen.getByText("14/14 players")).toBeInTheDocument();
    expect(screen.getByText("1/1 coach")).toBeInTheDocument();
    expect(screen.getByText("1/1 manager")).toBeInTheDocument();
  });

  it("hides free-agent stats and footer outside team-or-free-agent tournaments", () => {
    renderWorkspace({ sportName: "Padel", sportKey: "padel" });

    expect(screen.queryByText("Free agents")).not.toBeInTheDocument();
    expect(screen.queryByText(/Unassigned free agents:/)).not.toBeInTheDocument();
  });

  it("explains exact 14-player formation and remaining staff requirements", async () => {
    const user = userEvent.setup();
    state.workspace.tournament.registration_policy = "team_or_free_agent";
    state.workspace.tournament.team_size = 11;
    state.workspace.unassigned_free_agents = 28;
    state.workspace.participants = Array.from({ length: 28 }, (_, index) => freeAgent(index + 1));
    rpc.mockResolvedValue({
      data: {
        eligible_players: 28,
        players_per_team: 14,
        team_count: 2,
        remainder: 0,
        valid: true,
        staff_required_per_team: { coach: 1, manager: 1 },
      },
      error: null,
    });
    renderWorkspace({ sportName: "Football", sportKey: "football" });

    await user.click(screen.getAllByRole("checkbox")[0]);
    await user.click(screen.getByRole("button", { name: "Preview formation" }));

    expect(await screen.findByText("Eligible players: 28 · Teams: 2 · Players per team: 14 · Remainder: 0")).toBeInTheDocument();
    expect(screen.getByText("Formation creates groups of 14 players. Each team still requires one coach and one manager before roster lock and tournament start.")).toBeInTheDocument();
  });
});
