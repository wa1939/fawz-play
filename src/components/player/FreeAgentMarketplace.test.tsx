import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import FreeAgentMarketplace from "./FreeAgentMarketplace";

const { marketMock, registrationMock, rosterMock, teamsMock, rpcMock, toastMock } = vi.hoisted(() => ({
  marketMock: vi.fn(),
  registrationMock: vi.fn(),
  rosterMock: vi.fn(),
  teamsMock: vi.fn(),
  rpcMock: vi.fn(),
  toastMock: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "10000000-0000-4000-8000-000000000001" } }) }));
vi.mock("@/features/tournament/api/registrationQueries", () => ({ fetchFreeAgentMarketplace: marketMock, fetchRegistrationState: registrationMock, fetchTournamentRoster: rosterMock }));
vi.mock("@/features/tournament/api/queries", () => ({ fetchTournamentTeams: teamsMock }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: rpcMock } }));
vi.mock("@/hooks/use-toast", () => ({ toast: toastMock }));

describe("FreeAgentMarketplace safe projection", () => {
  beforeEach(() => {
    marketMock.mockReset();
    registrationMock.mockReset();
    rosterMock.mockReset();
    teamsMock.mockReset();
    rpcMock.mockReset();
    toastMock.mockReset();
    marketMock.mockResolvedValue([{ participantId: "20000000-0000-4000-8000-000000000001", athleteId: "21000000-0000-4000-8000-000000000001", userId: "30000000-0000-4000-8000-000000000001", fullNameAr: null, fullNameEn: "Available Player", avatarUrl: null, position: null, secondaryPosition: null, skillLevel: null, yearsPlaying: null, preferredSide: null, availability: null, bio: null, endorsementCount: 0, pendingInviteStatus: null }]);
    registrationMock.mockResolvedValue({ registered: false, participantId: null, mode: null, teamId: null, managedTeamId: null, genderDivision: "male", registrationPolicy: "team_or_free_agent", eligible: true, allowedActions: [], blockingCodes: [], primaryBlockingCode: null });
    rosterMock.mockResolvedValue([]);
    teamsMock.mockResolvedValue([]);
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
  });

  it("renders optional profile gaps without exposing gender", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><LanguageProvider><FreeAgentMarketplace tournamentId="40000000-0000-4000-8000-000000000001" sport={{ key: "football" }} /></LanguageProvider></QueryClientProvider>);
    expect(await screen.findByText("Available Player")).toBeVisible();
    expect(screen.getByText(/Position not provided/)).toBeVisible();
    expect(screen.queryByText(/male|female|men|women/i)).not.toBeInTheDocument();
  });

  it("shows the unavailable state for non-Football without issuing market or roster queries", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><LanguageProvider><FreeAgentMarketplace tournamentId="40000000-0000-4000-8000-000000000001" sport={{ key: "padel" }} /></LanguageProvider></QueryClientProvider>);

    expect(screen.getByText("The player market is available only for Football.")).toBeVisible();
    await Promise.resolve();
    expect(marketMock).not.toHaveBeenCalled();
    expect(teamsMock).not.toHaveBeenCalled();
    expect(rosterMock).not.toHaveBeenCalled();
  });

  it("fills a real player vacancy immediately with the opaque athlete id, canonical position and latest version", async () => {
    const teamId = "50000000-0000-4000-8000-000000000001";
    teamsMock.mockResolvedValue([{
      id: teamId,
      tournament_id: "40000000-0000-4000-8000-000000000001",
      name: "Titans XI",
      crest_url: null,
      club_code: null,
      captain_user_id: null,
      owner_user_id: "10000000-0000-4000-8000-000000000001",
      entry_kind: "team",
      is_locked: false,
      pot: null,
      seed: null,
      version: 2,
      created_at: "2026-07-18T00:00:00Z",
    }]);
    registrationMock.mockResolvedValue({ registered: true, participantId: null, mode: "free_agent", teamId: null, managedTeamId: teamId, genderDivision: "male", registrationPolicy: "team_or_free_agent", eligible: true, allowedActions: ["manage_roster"], blockingCodes: [], primaryBlockingCode: null });
    rosterMock.mockResolvedValue(Array.from({ length: 15 }, (_, index) => ({
      entry_kind: "participant",
      entry_id: `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      athlete_id: `61000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      user_id: `62000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      tournament_id: "40000000-0000-4000-8000-000000000001",
      team_id: teamId,
      full_name_ar: null,
      full_name_en: `Roster ${index + 1}`,
      avatar_url: null,
      team_role: index < 13 ? "substitute" : index === 13 ? "coach" : "manager",
      position: index < 13 ? (index === 0 ? "GK" : "CB") : null,
      activation_status: "active",
      rostered_at: "2026-07-18T00:00:00Z",
    })));
    rpcMock.mockResolvedValue({ data: { team: { id: teamId, owner_user_id: "10000000-0000-4000-8000-000000000001", captain_user_id: null, version: 3 }, roster: [], counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 0, goalkeepers: 1 }, entry: { entry_kind: "participant", entry_id: "70000000-0000-4000-8000-000000000001", athlete_id: "21000000-0000-4000-8000-000000000001", team_role: "substitute", position: "ST" } }, error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<QueryClientProvider client={client}><LanguageProvider><FreeAgentMarketplace tournamentId="40000000-0000-4000-8000-000000000001" sport={{ key: "football" }} /></LanguageProvider></QueryClientProvider>);
    const position = await screen.findByRole("combobox", { name: "Position for Available Player" });
    expect(screen.queryByText(/Invite/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Available Player" })).toBeDisabled();
    fireEvent.change(position, { target: { value: "ST" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Available Player" }));

    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("fill_football_roster_vacancy", {
      p_team_id: teamId,
      p_expected_team_version: 2,
      p_athlete_id: "21000000-0000-4000-8000-000000000001",
      p_role: "player",
      p_position: "ST",
    }));
    expect(rpcMock).not.toHaveBeenCalledWith("send_team_invite", expect.anything());
  });

  it("renders no mutation action for an outsider", async () => {
    registrationMock.mockResolvedValue({ registered: true, participantId: null, mode: "free_agent", teamId: null, managedTeamId: null, genderDivision: "male", registrationPolicy: "team_or_free_agent", eligible: true, allowedActions: ["view_market"], blockingCodes: [], primaryBlockingCode: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><LanguageProvider><FreeAgentMarketplace tournamentId="40000000-0000-4000-8000-000000000001" sport={{ key: "football" }} /></LanguageProvider></QueryClientProvider>);
    expect(await screen.findByText("Available Player")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add Available Player" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Invite/i)).not.toBeInTheDocument();
  });

  it("renders no mutation action when the managed roster has no player vacancy", async () => {
    const teamId = "50000000-0000-4000-8000-000000000001";
    teamsMock.mockResolvedValue([{ id: teamId, tournament_id: "40000000-0000-4000-8000-000000000001", name: "Full XI", crest_url: null, club_code: null, captain_user_id: null, owner_user_id: "10000000-0000-4000-8000-000000000001", entry_kind: "team", is_locked: false, pot: null, seed: null, version: 7, created_at: "2026-07-18T00:00:00Z" }]);
    registrationMock.mockResolvedValue({ registered: true, participantId: null, mode: "free_agent", teamId: null, managedTeamId: teamId, genderDivision: "male", registrationPolicy: "team_or_free_agent", eligible: true, allowedActions: ["manage_roster"], blockingCodes: [], primaryBlockingCode: null });
    rosterMock.mockResolvedValue(Array.from({ length: 16 }, (_, index) => ({ entry_kind: "participant", entry_id: `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, athlete_id: `61000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, user_id: `62000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, tournament_id: "40000000-0000-4000-8000-000000000001", team_id: teamId, full_name_ar: null, full_name_en: `Roster ${index + 1}`, avatar_url: null, team_role: index < 14 ? "substitute" : index === 14 ? "coach" : "manager", position: index < 14 ? (index === 0 ? "GK" : "CB") : null, activation_status: "active", rostered_at: "2026-07-18T00:00:00Z" })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><LanguageProvider><FreeAgentMarketplace tournamentId="40000000-0000-4000-8000-000000000001" sport={{ key: "football" }} /></LanguageProvider></QueryClientProvider>);
    expect(await screen.findByText("Your team roster is currently full.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add Available Player" })).not.toBeInTheDocument();
  });
});
