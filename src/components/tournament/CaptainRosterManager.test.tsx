import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import CaptainRosterManager from "./CaptainRosterManager";

const { candidatesMock, rpcMock } = vi.hoisted(() => ({ candidatesMock: vi.fn(), rpcMock: vi.fn() }));
vi.mock("@/features/tournament/api/registrationQueries", () => ({ fetchTeamCandidates: candidatesMock }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: rpcMock } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const tournamentId = "10000000-0000-4000-8000-000000000001";
const teamId = "20000000-0000-4000-8000-000000000001";
const team = {
  id: teamId,
  tournament_id: tournamentId,
  name: "Aces Pair",
  crest_url: null,
  club_code: null,
  captain_user_id: "30000000-0000-4000-8000-000000000001",
  owner_user_id: "30000000-0000-4000-8000-000000000001",
  entry_kind: "team" as const,
  is_locked: false,
  pot: null,
  seed: null,
  version: 2,
  created_at: "2026-07-18T00:00:00Z",
};
const participants = [{
  id: "40000000-0000-4000-8000-000000000001",
  tournament_id: tournamentId,
  user_id: team.captain_user_id,
  team_id: teamId,
  is_free_agent: false,
  team_role: "starter" as const,
  position: null,
  registered_at: "2026-07-18T00:00:00Z",
}];
const padel = { id: tournamentId, sport: { key: "padel" }, squad_max: null, team_size: 2 };
const football = { id: tournamentId, sport: { key: "football" }, squad_max: 16, team_size: 11 };

function candidate(index: number, overrides: Record<string, unknown> = {}) {
  return {
    user_id: `50000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    full_name_ar: null,
    full_name_en: `Candidate ${index}`,
    avatar_url: null,
    position: null,
    secondary_position: null,
    is_registered: false,
    pending_invite: false,
    ...overrides,
  };
}

function renderManager(tournament = padel) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={client}>
      <LanguageProvider><CaptainRosterManager tournament={tournament} team={team} participants={participants} onChanged={onChanged} /></LanguageProvider>
    </QueryClientProvider>,
  );
  return { onChanged };
}

describe("CaptainRosterManager", () => {
  beforeEach(() => {
    candidatesMock.mockReset().mockResolvedValue([candidate(1)]);
    rpcMock.mockReset();
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
  });
  afterEach(() => vi.useRealTimers());

  it("has no Football invitation path", async () => {
    renderManager(football);
    expect(document.body).not.toHaveTextContent(/Invite/);
    await Promise.resolve();
    expect(candidatesMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("keeps the non-Football participant invitation flow unchanged", async () => {
    const { onChanged } = renderManager();
    expect(await screen.findByText("Players 1/2")).toBeVisible();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    rpcMock.mockResolvedValue({ data: { id: "60000000-0000-4000-8000-000000000001", tournament_id: tournamentId, team_id: teamId, player_id: candidate(1).user_id, invited_by: team.owner_user_id, requested_role: "starter", requested_position: null, message: null, status: "pending", created_at: "2026-07-18T00:00:00Z", responded_at: null }, error: null });
    fireEvent.click(await screen.findByRole("button", { name: "Invite Candidate 1" }));
    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("send_team_invite", {
      p_team_id: teamId,
      p_expected_team_version: 2,
      p_invitee_user_id: candidate(1).user_id,
      p_requested_role: "starter",
      p_requested_position: null,
      p_message: null,
    }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("debounces non-Football athlete searches", async () => {
    vi.useFakeTimers();
    renderManager();
    await act(async () => { await Promise.resolve(); });
    candidatesMock.mockClear();
    fireEvent.change(screen.getByRole("textbox", { name: "Search athletes" }), { target: { value: "Nora" } });
    await act(async () => { vi.advanceTimersByTime(299); });
    expect(candidatesMock).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); await Promise.resolve(); });
    expect(candidatesMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ search: "Nora" }));
  });

  it("keeps non-Football candidate pagination", async () => {
    const firstPage = Array.from({ length: 20 }, (_, index) => candidate(index + 1));
    candidatesMock.mockImplementation((_client, input: { afterUserId?: string | null }) => Promise.resolve(input.afterUserId ? [candidate(21)] : firstPage));
    renderManager();
    expect(await screen.findByText("Candidate 1")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Candidate 21")).toBeVisible();
  });

  it("keeps occupied and pending Padel candidates unavailable", async () => {
    candidatesMock.mockResolvedValue([
      candidate(31, { full_name_en: "Occupied Candidate", is_registered: true, in_other_team: true }),
      candidate(32, { full_name_en: "Pending Candidate", pending_invite: true }),
    ]);
    renderManager();
    expect(await screen.findByRole("button", { name: "Invite Occupied Candidate" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Invite Pending Candidate" })).toBeDisabled();
    expect(screen.getByText("Already on another team — that registration must be removed first")).toBeVisible();
    expect(screen.getByText("Invitation pending")).toBeVisible();
  });
});
