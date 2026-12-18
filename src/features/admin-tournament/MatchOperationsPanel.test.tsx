import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { AdminMatchWorkspace } from "@/features/tournament/api/contracts";
import { MatchEventEditor, MatchLineupEditor, MatchResultEditor, MatchStatusControl } from "./MatchOperationsPanel";

const rpc = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

const teamAId = "10000000-0000-4000-8000-000000000003";
const teamBId = "10000000-0000-4000-8000-000000000004";

const match = {
  id: "10000000-0000-4000-8000-000000000001", tournament_id: "10000000-0000-4000-8000-000000000002",
  status: "scheduled", stage: "league", version: 3, result_revision: 0, result_payload: null,
  scheduled_at: null, venue: null, venue_address: null, venue_lat: null, venue_lng: null, notes: null,
  participant_a_id: teamAId, participant_b_id: teamBId,
  winner_id: null, is_live: false, minute: null, current_period: null, round: 1, match_order: 1,
  group_id: null, best_of: 1, fixture_draw_id: null, fixture_key: null, source_a_match_id: null, source_b_match_id: null,
  status_reason: null, allowed_transitions: ["live", "postponed", "cancelled"],
  result_descriptor: { kind: "aggregate", best_of: 1, allows_draw: false, allows_penalties: true, allows_walkover: true, allows_admin_decision: true, can_submit: true, can_correct: false, can_rollback: false },
  dependencies: { dependent_count: 0, dependent_started: false, can_delete: true },
  operations: { can_edit_logistics: true, can_publish_lineup: true, can_edit_events: true }, events: [], lineups: [],
} as AdminMatchWorkspace["matches"][number];

const participant = (index: number, teamId: string, role: "starter" | "substitute" | "coach" | "manager") => ({
  id: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  tournament_id: match.tournament_id,
  user_id: `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  team_id: teamId,
  is_free_agent: false,
  team_role: role,
  position: role === "starter" || role === "substitute" ? "DF" : null,
  registered_at: "2026-07-17T00:00:00Z",
  full_name_ar: null,
  full_name_en: role === "coach" ? `Coach ${index}` : role === "manager" ? `Manager ${index}` : `Player ${index}`,
  avatar_url: null,
});

const teamAPlayers = [
  ...Array.from({ length: 11 }, (_, index) => participant(index + 1, teamAId, "starter")),
  ...Array.from({ length: 3 }, (_, index) => participant(index + 12, teamAId, "substitute")),
];
const workspace = {
  tournament: { id: match.tournament_id, team_size: 11 },
  teams: [{ id: teamAId, name: "Titans XI" }, { id: teamBId, name: "United FC" }],
  participants: [...teamAPlayers, participant(15, teamAId, "coach"), participant(16, teamAId, "manager"), participant(17, teamBId, "starter")],
} as AdminMatchWorkspace;

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><LanguageProvider>{ui}</LanguageProvider></QueryClientProvider>);
}

describe("match control policies", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
    rpc.mockReset();
  });

  it("renders only server-approved lifecycle transitions", () => {
    renderWithProviders(<MatchStatusControl match={match} />);
    expect(screen.getByRole("button", { name: "Live" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Postponed" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Completed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Draft" })).not.toBeInTheDocument();
  });

  it("does not enable a tied aggregate result when draws are forbidden", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MatchResultEditor match={match} />);
    const inputs = screen.getAllByRole("spinbutton");
    await user.type(inputs[0], "2");
    await user.type(inputs[1], "2");
    expect(screen.getByRole("button", { name: "Submit result" })).toBeDisabled();
  });

  it("publishes exactly the selected 11 players and retains selections per team", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { published: true }, error: null });
    renderWithProviders(<MatchLineupEditor match={match} workspace={workspace} />);

    expect(screen.getAllByRole("checkbox")).toHaveLength(14);
    expect(screen.queryByText("Coach 15")).not.toBeInTheDocument();
    expect(screen.queryByText("Manager 16")).not.toBeInTheDocument();

    const teamSelect = screen.getByRole("combobox", { name: "Lineup team" });
    const firstPlayer = screen.getByRole("checkbox", { name: "Player 1" });
    await user.click(firstPlayer);
    await user.selectOptions(teamSelect, teamBId);
    await user.click(screen.getByRole("checkbox", { name: "Player 17" }));
    await user.selectOptions(teamSelect, teamAId);
    expect(screen.getByRole("checkbox", { name: "Player 1" })).toBeChecked();

    const playerCheckboxes = screen.getAllByRole("checkbox");
    for (const checkbox of playerCheckboxes.slice(1, 10)) await user.click(checkbox);
    const publish = screen.getByRole("button", { name: "Publish lineup" });
    expect(publish).toBeDisabled();

    await user.click(playerCheckboxes[10]);
    expect(publish).toBeEnabled();
    await user.click(publish);

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_publish_match_lineup", {
      p_match_id: match.id,
      p_team_id: teamAId,
      p_expected_version: 0,
      p_entries: teamAPlayers.slice(0, 11).map((player) => ({ participant_id: player.id, role: "starter", position: null, shirt_number: null })),
    }));
  });

  it("scopes event players to the selected team and clears attribution for team-only events", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { saved: true }, error: null });
    renderWithProviders(<MatchEventEditor match={match} workspace={workspace} />);

    const teamSelect = screen.getByRole("combobox", { name: "Event team" });
    const playerSelect = screen.getByRole("combobox", { name: "Event player" });
    expect(within(playerSelect).getAllByRole("option")).toHaveLength(15);
    expect(within(playerSelect).getByRole("option", { name: "No player" })).toBeInTheDocument();
    expect(within(playerSelect).queryByRole("option", { name: "Coach 15" })).not.toBeInTheDocument();
    expect(within(playerSelect).queryByRole("option", { name: "Manager 16" })).not.toBeInTheDocument();

    await user.selectOptions(teamSelect, "");
    expect(within(playerSelect).getAllByRole("option")).toHaveLength(1);
    expect(within(playerSelect).getByRole("option", { name: "No player" })).toBeInTheDocument();

    await user.selectOptions(teamSelect, teamBId);
    expect(within(playerSelect).getAllByRole("option")).toHaveLength(2);
    expect(within(playerSelect).getByRole("option", { name: "Player 17" })).toBeInTheDocument();
    expect(within(playerSelect).queryByRole("option", { name: "Player 1" })).not.toBeInTheDocument();
    expect(within(playerSelect).queryByRole("option", { name: "Coach 15" })).not.toBeInTheDocument();

    await user.selectOptions(playerSelect, workspace.participants.at(-1)!.user_id);
    await user.selectOptions(teamSelect, "");
    expect(playerSelect).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Add event" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_upsert_match_event", expect.objectContaining({
      p_event: expect.objectContaining({ team_id: null, user_id: null }),
    })));
  });
});
