import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import type { RegistrationState } from "@/features/tournament/api/contracts";
import RegisterPanel from "./RegisterPanel";

const { rpcMock, teamsFetchMock, participantsFetchMock, invitesFetchMock } = vi.hoisted(() => ({ rpcMock: vi.fn(), teamsFetchMock: vi.fn(), participantsFetchMock: vi.fn(), invitesFetchMock: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "10000000-0000-4000-8000-000000000001" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: rpcMock, from: vi.fn() } }));
vi.mock("@/features/tournament/api/queries", () => ({
  fetchTournamentTeams: teamsFetchMock,
  fetchTournamentParticipants: participantsFetchMock,
  fetchTeamInvites: invitesFetchMock,
}));
vi.mock("./CaptainRosterManager", () => ({ default: ({ team }: { team: { name: string } }) => <div>Manage roster for {team.name}</div> }));
vi.mock("./FootballRosterManager", () => ({ default: ({ team }: { team: { name: string } }) => <div>Manage Football roster for {team.name}</div> }));

const tournament = { id: "20000000-0000-4000-8000-000000000001", format: "team", team_size: 11, squad_min: 12, squad_max: 16, sport: { key: "football" } };
const teamId = "30000000-0000-4000-8000-000000000001";
const successorId = "40000000-0000-4000-8000-000000000001";
const coachId = "40000000-0000-4000-8000-000000000002";
const managerId = "40000000-0000-4000-8000-000000000003";
const baseState: RegistrationState = {
  registered: false, participantId: null, mode: null, teamId: null, managedTeamId: null, genderDivision: "male",
  registrationPolicy: "team_only", eligible: true, allowedActions: [], blockingCodes: [], primaryBlockingCode: null,
};

function renderPanel(
  state: RegistrationState,
  tournamentOverride = tournament,
  seedDependencies = true,
  participantOverrides?: Array<Record<string, unknown>>,
) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(tournamentKeys.registration(tournamentOverride.id), state);
  client.setQueryData([...tournamentKeys.invites(tournamentOverride.id), "10000000-0000-4000-8000-000000000001"], []);
  if (seedDependencies && (state.allowedActions.includes("transfer_captain") || state.allowedActions.includes("manage_roster"))) {
    client.setQueryData(tournamentKeys.teams(tournamentOverride.id), [{ id: teamId, tournament_id: tournamentOverride.id, name: "Titans XI", crest_url: null, club_code: null, captain_user_id: "10000000-0000-4000-8000-000000000001", owner_user_id: "10000000-0000-4000-8000-000000000001", entry_kind: "team", is_locked: false, pot: null, seed: null, version: 2, created_at: "2026-07-17T00:00:00Z" }]);
    client.setQueryData(tournamentKeys.participants(tournamentOverride.id), participantOverrides ?? [
      { id: "50000000-0000-4000-8000-000000000001", tournament_id: tournamentOverride.id, user_id: "10000000-0000-4000-8000-000000000001", team_id: teamId, is_free_agent: false, team_role: "starter", position: "GK", registered_at: "2026-07-17T00:00:00Z" },
      { id: "60000000-0000-4000-8000-000000000001", tournament_id: tournamentOverride.id, user_id: successorId, team_id: teamId, is_free_agent: false, team_role: "starter", position: "DF", registered_at: "2026-07-17T00:00:00Z" },
    ]);
    client.setQueryData(["tournaments", tournamentOverride.id, "transfer-successors", successorId], [{ id: successorId, full_name_ar: null, full_name_en: "New Captain" }]);
  }
  return render(<QueryClientProvider client={client}><LanguageProvider><RegisterPanel tournament={tournamentOverride} /></LanguageProvider></QueryClientProvider>);
}

describe("RegisterPanel policy actions", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    teamsFetchMock.mockReset().mockResolvedValue([]);
    participantsFetchMock.mockReset().mockResolvedValue([]);
    invitesFetchMock.mockReset().mockResolvedValue([]);
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
  });

  it("offers team creation and free-player registration for Football", () => {
    renderPanel({ ...baseState, registrationPolicy: "team_or_free_agent", allowedActions: ["create_team", "join_free_agent"] });
    expect(screen.getByRole("button", { name: "Create a team" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join as free player" })).toBeInTheDocument();
  });

  it("offers only team creation for a Padel team-only tournament", () => {
    renderPanel({ ...baseState, registrationPolicy: "team_only", allowedActions: ["create_team"] }, { ...tournament, sport: { key: "padel" } });
    expect(screen.getByRole("button", { name: "Create a team" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join as free player" })).not.toBeInTheDocument();
  });

  it("offers one direct action for individual sports", () => {
    renderPanel({ ...baseState, registrationPolicy: "individual", allowedActions: ["register_individual"] });
    expect(screen.getByRole("button", { name: "Register as player" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create a team" })).not.toBeInTheDocument();
  });

  it("explains an opposite-division block without registration controls", () => {
    renderPanel({ ...baseState, eligible: false, blockingCodes: ["DIVISION_MISMATCH"], primaryBlockingCode: "DIVISION_MISMATCH" });
    expect(screen.getAllByText("Registration is available only in your division.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Create a team" })).not.toBeInTheDocument();
  });

  it("requires review and confirmation before transferring captaincy", async () => {
    rpcMock.mockResolvedValue({ data: { id: teamId, tournament_id: tournament.id, name: "Titans XI", crest_url: null, club_code: null, captain_user_id: successorId, entry_kind: "team", is_locked: false, pot: null, seed: null, version: 3, created_at: "2026-07-17T00:00:00Z" }, error: null });
    renderPanel({ ...baseState, registered: true, mode: "team", teamId, managedTeamId: teamId, allowedActions: ["transfer_captain"] });
    fireEvent.change(screen.getByRole("combobox", { name: "New captain" }), { target: { value: successorId } });
    fireEvent.click(screen.getByRole("button", { name: "Review transfer" }));
    expect(rpcMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm captain transfer" }));
    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("transfer_team_captain", { p_team_id: teamId, p_new_captain_user_id: successorId, p_expected_team_version: 2 }));
  });

  it("offers captain transfer only to playing teammates", () => {
    renderPanel(
      { ...baseState, registered: true, mode: "team", teamId, managedTeamId: teamId, allowedActions: ["transfer_captain"] },
      tournament,
      true,
      [
        { id: "50000000-0000-4000-8000-000000000001", tournament_id: tournament.id, user_id: "10000000-0000-4000-8000-000000000001", team_id: teamId, is_free_agent: false, team_role: "starter", position: "GK", registered_at: "2026-07-17T00:00:00Z" },
        { id: "60000000-0000-4000-8000-000000000001", tournament_id: tournament.id, user_id: successorId, team_id: teamId, is_free_agent: false, team_role: "substitute", position: "CB", registered_at: "2026-07-17T00:00:00Z" },
        { id: "60000000-0000-4000-8000-000000000002", tournament_id: tournament.id, user_id: coachId, team_id: teamId, is_free_agent: false, team_role: "coach", position: null, registered_at: "2026-07-17T00:00:00Z" },
        { id: "60000000-0000-4000-8000-000000000003", tournament_id: tournament.id, user_id: managerId, team_id: teamId, is_free_agent: false, team_role: "manager", position: null, registered_at: "2026-07-17T00:00:00Z" },
      ],
    );

    expect(screen.getAllByRole("option").map((option) => option.getAttribute("value")))
      .toEqual(["", successorId]);
  });

  it("renders roster management for the actor's team only when authorized by the server", () => {
    renderPanel({ ...baseState, registered: true, participantId: "50000000-0000-4000-8000-000000000001", mode: "team", teamId, managedTeamId: teamId, allowedActions: ["manage_roster"] });
    expect(screen.getByText("Manage Football roster for Titans XI")).toBeVisible();
  });

  it("resolves a withdrawn Football owner's team from managedTeamId and keeps membership separate", () => {
    renderPanel({ ...baseState, registered: true, participantId: "50000000-0000-4000-8000-000000000001", mode: "free_agent", teamId: null, managedTeamId: teamId, allowedActions: ["manage_roster"] });
    expect(screen.getByText("Manage Football roster for Titans XI")).toBeVisible();
  });

  it("keeps roster management and captain transfer on a withdrawn Football owner's managed team", async () => {
    rpcMock.mockResolvedValue({ data: { id: teamId, tournament_id: tournament.id, name: "Titans XI", crest_url: null, club_code: null, captain_user_id: successorId, entry_kind: "team", is_locked: false, pot: null, seed: null, version: 3, created_at: "2026-07-17T00:00:00Z" }, error: null });
    renderPanel({ ...baseState, registered: true, mode: "free_agent", teamId: null, managedTeamId: teamId, allowedActions: ["manage_roster", "transfer_captain"] });

    expect(screen.getByText("Manage Football roster for Titans XI")).toBeVisible();
    fireEvent.change(screen.getByRole("combobox", { name: "New captain" }), { target: { value: successorId } });
    fireEvent.click(screen.getByRole("button", { name: "Review transfer" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm captain transfer" }));

    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("transfer_team_captain", {
      p_team_id: teamId,
      p_new_captain_user_id: successorId,
      p_expected_team_version: 2,
    }));
  });

  it("keeps Leave team visible for an owner who is still a participant", () => {
    renderPanel({ ...baseState, registered: true, participantId: "50000000-0000-4000-8000-000000000001", mode: "team", teamId, managedTeamId: teamId, allowedActions: ["manage_roster", "leave_team"] });
    expect(screen.getByRole("button", { name: "Leave team" })).toBeVisible();
  });

  it("shows a Football roster-control dependency skeleton and does not fetch redundant participants", async () => {
    teamsFetchMock.mockReturnValue(new Promise(() => undefined));
    renderPanel({ ...baseState, registered: true, mode: "free_agent", managedTeamId: teamId, allowedActions: ["manage_roster"] }, tournament, false);
    expect(await screen.findByText("Loading roster controls")).toBeVisible();
    expect(participantsFetchMock).not.toHaveBeenCalled();
  });

  it("shows a retryable dependency error instead of silently hiding authorized roster controls", async () => {
    teamsFetchMock.mockRejectedValue(new Error("offline"));
    renderPanel({ ...baseState, registered: true, mode: "free_agent", managedTeamId: teamId, allowedActions: ["manage_roster"] }, tournament, false);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load roster controls");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(teamsFetchMock).toHaveBeenCalledTimes(2));
    expect(participantsFetchMock).not.toHaveBeenCalled();
  });
});
