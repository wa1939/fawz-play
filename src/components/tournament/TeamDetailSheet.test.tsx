import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TournamentRosterMember } from "@/features/tournament/api/contracts";
import TeamDetailSheet from "./TeamDetailSheet";

const { useQueryMock } = vi.hoisted(() => ({ useQueryMock: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: useQueryMock }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ lang: "en", dir: "ltr", t: (_ar: string, en: string) => en }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const tournamentId = "10000000-0000-4000-8000-000000000001";
const teamId = "20000000-0000-4000-8000-000000000001";
const footballRoster: TournamentRosterMember[] = Array.from({ length: 16 }, (_, index) => ({
  entry_kind: index === 13 || index === 14 ? "reservation" : "participant",
  entry_id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  athlete_id: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  user_id: index === 13 || index === 14 ? null : `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  tournament_id: tournamentId,
  team_id: teamId,
  full_name_ar: null,
  full_name_en: index === 14 ? "Coach One" : index === 15 ? "Manager One" : `Player ${index + 1}`,
  avatar_url: null,
  team_role: index < 14 ? (index === 0 ? "starter" : "substitute") : index === 14 ? "coach" : "manager",
  position: index < 14 ? (index === 0 ? "GK" : "CB") : null,
  activation_status: index === 13 ? "pending" : index === 14 ? "conflict" : "active",
  rostered_at: "2026-07-18T00:00:00Z",
}));

describe("TeamDetailSheet roster roles", () => {
  beforeEach(() => useQueryMock.mockReset().mockReturnValue({ data: [], isLoading: false }));

  it("groups the combined Football roster and renders pending/conflict entries without querying a null profile", () => {
    render(<TeamDetailSheet
      open
      onOpenChange={vi.fn()}
      sportKey="football"
      footballRoster={footballRoster}
      team={{ id: teamId, name: "Titans XI", crest_url: null, captain_user_id: footballRoster[0].user_id }}
    />);

    expect(screen.getByText(/14 players/)).toBeInTheDocument();
    expect(screen.getByText(/1 coach/)).toBeInTheDocument();
    expect(screen.getByText(/1 manager/)).toBeInTheDocument();
    expect(screen.getByText("Players · 14")).toBeInTheDocument();
    expect(screen.getByText("Coach · 1")).toBeInTheDocument();
    expect(screen.getByText("Manager · 1")).toBeInTheDocument();
    expect(screen.getByText("Captain")).toBeInTheDocument();
    expect(screen.getByText("Account not activated yet")).toBeInTheDocument();
    expect(screen.getByText("Requires administrator review")).toBeInTheDocument();
    expect(useQueryMock).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  it("retains the participant roster query for a non-Football team", () => {
    useQueryMock.mockReturnValue({ data: [{ user_id: "60000000-0000-4000-8000-000000000001", team_role: "starter", position: null, profile: { full_name_ar: null, full_name_en: "Padel Player", avatar_url: null, kunya: null } }], isLoading: false });
    render(<TeamDetailSheet open onOpenChange={vi.fn()} sportKey="padel" team={{ id: teamId, name: "Padel Pair", crest_url: null, captain_user_id: null }} />);
    expect(screen.getByText("Padel Player")).toBeVisible();
    expect(useQueryMock).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
  });

  it("shows a Football roster skeleton instead of a real empty state while loading", () => {
    render(<TeamDetailSheet open onOpenChange={vi.fn()} sportKey="football" footballRosterLoading team={{ id: teamId, name: "Titans XI", crest_url: null, captain_user_id: null }} />);
    expect(screen.getByLabelText("Loading roster")).toBeVisible();
    expect(screen.queryByText("No members yet")).not.toBeInTheDocument();
  });

  it("shows a retryable Football roster error instead of treating failure as an empty roster", () => {
    const retry = vi.fn();
    render(<TeamDetailSheet open onOpenChange={vi.fn()} sportKey="football" footballRosterError={new Error("offline")} onFootballRosterRetry={retry} team={{ id: teamId, name: "Titans XI", crest_url: null, captain_user_id: null }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load team roster");
    expect(screen.queryByText("No members yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
