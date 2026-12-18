import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { TournamentRosterMember, TournamentTeam } from "@/features/tournament/api/contracts";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import FootballRosterManager from "./FootballRosterManager";

const { rpcMock, rosterMock, authUser } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  rosterMock: vi.fn(),
  authUser: { id: "10000000-0000-4000-8000-000000000001" },
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock("@/features/tournament/api/registrationQueries", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/tournament/api/registrationQueries")>(),
  fetchTournamentRoster: rosterMock,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: rpcMock } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./FootballAthletePicker", () => ({
  default: ({ role, onSelect }: { role: "player" | "coach" | "manager"; onSelect: (candidate: Record<string, unknown>, position: string | null) => void }) => (
    <button type="button" onClick={() => onSelect({
      athlete_id: "70000000-0000-4000-8000-000000000001",
      user_id: "71000000-0000-4000-8000-000000000001",
      full_name_ar: null,
      full_name_en: "Replacement Athlete",
      avatar_url: null,
      activated: true,
      position: role === "player" ? "ST" : null,
      secondary_position: null,
      availability_status: "available",
    }, role === "player" ? "ST" : null)}>Test select {role}</button>
  ),
}));

const tournamentId = "20000000-0000-4000-8000-000000000001";
const teamId = "30000000-0000-4000-8000-000000000001";
const team: TournamentTeam = {
  id: teamId,
  tournament_id: tournamentId,
  name: "Titans XI",
  crest_url: null,
  club_code: null,
  captain_user_id: null,
  owner_user_id: authUser.id,
  entry_kind: "team",
  is_locked: false,
  pot: null,
  seed: null,
  version: 4,
  created_at: "2026-07-18T00:00:00Z",
};

function member(index: number, overrides: Partial<TournamentRosterMember> = {}): TournamentRosterMember {
  return {
    entry_kind: "participant",
    entry_id: `40000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    athlete_id: `50000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    user_id: `60000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    tournament_id: tournamentId,
    team_id: teamId,
    full_name_ar: null,
    full_name_en: `Member ${index}`,
    avatar_url: null,
    team_role: index <= 14 ? "substitute" : index === 15 ? "coach" : "manager",
    position: index <= 14 ? (index === 1 ? "GK" : "CB") : null,
    activation_status: "active",
    rostered_at: "2026-07-18T00:00:00Z",
    ...overrides,
  };
}

function renderManager(rows: TournamentRosterMember[], teamOverride: TournamentTeam = team) {
  rosterMock.mockResolvedValue(rows);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <FootballRosterManager tournamentId={tournamentId} team={teamOverride} onChanged={onChanged} />
      </LanguageProvider>
    </QueryClientProvider>,
  );
  return { client, onChanged };
}

describe("FootballRosterManager", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rosterMock.mockReset();
    authUser.id = team.owner_user_id;
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
  });

  it("groups the combined 14/1/1 roster and explains pending and conflict reservations without contact data", async () => {
    const rows = Array.from({ length: 16 }, (_, index) => member(index + 1));
    rows[12] = member(13, {
      entry_kind: "reservation",
      user_id: null,
      full_name_en: "Pending Athlete",
      activation_status: "pending",
    });
    rows[13] = member(14, {
      entry_kind: "reservation",
      user_id: null,
      full_name_en: "Conflict Athlete",
      activation_status: "conflict",
    });
    renderManager(rows);

    expect(await screen.findByText("Players · 14/14")).toBeVisible();
    expect(screen.getByText("Coach · 1/1")).toBeVisible();
    expect(screen.getByText("Manager · 1/1")).toBeVisible();
    expect(screen.getByText("Account not activated yet")).toBeVisible();
    expect(screen.getByText(/administrator review/i)).toBeVisible();
    expect(screen.queryByText(/@|email|phone|athlete number/i)).not.toBeInTheDocument();
  });

  it("removes a reservation using its exact entry kind and id, then invalidates every roster consumer", async () => {
    const reservation = member(17, { entry_kind: "reservation", user_id: null, activation_status: "pending", full_name_en: "Reserved Coach", team_role: "coach", position: null });
    const rows = [reservation, ...Array.from({ length: 14 }, (_, index) => member(index + 1)), member(16)];
    rpcMock.mockResolvedValue({ data: { team: { id: teamId, owner_user_id: team.owner_user_id, captain_user_id: null, version: 5 }, roster: rows.filter((row) => row.entry_id !== reservation.entry_id), counts: { players: 14, coaches: 0, managers: 1, total: 15, inactive: 0, goalkeepers: 1 }, removed: { member_kind: "reservation", member_id: reservation.entry_id, user_id: null, team_role: "coach", position: null } }, error: null });
    const { client, onChanged } = renderManager(rows);
    const invalidate = vi.spyOn(client, "invalidateQueries");

    fireEvent.click(await screen.findByRole("button", { name: "Remove Reserved Coach" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));

    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("remove_football_roster_member", {
      p_team_id: teamId,
      p_expected_team_version: 4,
      p_member_kind: "reservation",
      p_member_id: reservation.entry_id,
    }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tournamentKeys.roster(tournamentId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tournamentKeys.registration(tournamentId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tournamentKeys.teams(tournamentId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tournamentKeys.participants(tournamentId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tournamentKeys.readiness(tournamentId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tournamentKeys.freeAgents(tournamentId) });
  });

  it("removes an active participant using the participant identity rather than its athlete or user id", async () => {
    const participant = member(1, { full_name_en: "Active Player" });
    const rows = [participant, ...Array.from({ length: 13 }, (_, index) => member(index + 2)), member(15), member(16)];
    rpcMock.mockResolvedValue({ data: { team: { id: teamId, owner_user_id: team.owner_user_id, captain_user_id: null, version: 5 }, roster: rows.slice(1), counts: { players: 13, coaches: 1, managers: 1, total: 15, inactive: 0, goalkeepers: 0 }, removed: { member_kind: "participant", member_id: participant.entry_id, user_id: participant.user_id, team_role: "substitute", position: "GK" } }, error: null });
    renderManager(rows);

    fireEvent.click(await screen.findByRole("button", { name: "Remove Active Player" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("remove_football_roster_member", expect.objectContaining({
      p_member_kind: "participant",
      p_member_id: participant.entry_id,
    })));
  });

  it("keeps the confirmation visible and accessibly busy while removal is pending", async () => {
    const participant = member(1, { full_name_en: "Pending Removal" });
    const rows = [participant, member(15), member(16)];
    let resolveRpc!: (value: unknown) => void;
    rpcMock.mockReturnValue(new Promise((resolve) => { resolveRpc = resolve; }));
    renderManager(rows);

    fireEvent.click(await screen.findByRole("button", { name: "Remove Pending Removal" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(screen.getByRole("alertdialog")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Removing…" })).toBeDisabled();

    resolveRpc({ data: { team: { id: teamId, owner_user_id: team.owner_user_id, captain_user_id: null, version: 5 }, roster: rows.slice(1), counts: { players: 0, coaches: 1, managers: 1, total: 2, inactive: 0, goalkeepers: 0 }, removed: { member_kind: "participant", member_id: participant.entry_id, user_id: participant.user_id, team_role: "substitute", position: "GK" } }, error: null });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("fills one real player vacancy with a required canonical position and latest team version", async () => {
    const rows = [...Array.from({ length: 13 }, (_, index) => member(index + 1)), member(15), member(16)];
    const selectedAthleteId = "70000000-0000-4000-8000-000000000001";
    rosterMock.mockResolvedValue(rows);
    rpcMock.mockResolvedValue({ data: { team: { id: teamId, owner_user_id: team.owner_user_id, captain_user_id: null, version: 5 }, roster: rows, counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 0, goalkeepers: 1 }, entry: { entry_kind: "participant", entry_id: "80000000-0000-4000-8000-000000000001", athlete_id: selectedAthleteId, team_role: "substitute", position: "ST" } }, error: null });
    renderManager(rows);

    fireEvent.click(await screen.findByRole("button", { name: "Fill Player vacancy" }));
    fireEvent.click(screen.getByRole("button", { name: "Test select player" }));

    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("fill_football_roster_vacancy", {
      p_team_id: teamId,
      p_expected_team_version: 4,
      p_athlete_id: selectedAthleteId,
      p_role: "player",
      p_position: "ST",
    }));
  });

  it("allows an active manager to fill a staff vacancy with a null position", async () => {
    const manager = member(16);
    authUser.id = manager.user_id!;
    const rows = [...Array.from({ length: 14 }, (_, index) => member(index + 1)), manager];
    rpcMock.mockResolvedValue({ data: { team: { id: teamId, owner_user_id: team.owner_user_id, captain_user_id: null, version: 5 }, roster: rows, counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 0, goalkeepers: 1 }, entry: { entry_kind: "participant", entry_id: "80000000-0000-4000-8000-000000000001", athlete_id: "70000000-0000-4000-8000-000000000001", team_role: "coach", position: null } }, error: null });
    renderManager(rows);

    fireEvent.click(await screen.findByRole("button", { name: "Fill Coach vacancy" }));
    fireEvent.click(screen.getByRole("button", { name: "Test select coach" }));
    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("fill_football_roster_vacancy", expect.objectContaining({
      p_role: "coach",
      p_position: null,
    })));
  });

  it("shows the roster read-only to outsiders", async () => {
    authUser.id = "90000000-0000-4000-8000-000000000001";
    renderManager([member(1), member(15), member(16)]);
    expect(await screen.findByText("Member 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Remove|Fill/ })).not.toBeInTheDocument();
  });
});
