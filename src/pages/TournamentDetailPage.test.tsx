import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import TournamentDetailPage from "./TournamentDetailPage";

const { useQueryMock, rosterFetchMock, rosterRefetchMock, rosterQueryState, detailProps } = vi.hoisted(() => ({
  useQueryMock: vi.fn(),
  rosterFetchMock: vi.fn(),
  rosterRefetchMock: vi.fn(),
  rosterQueryState: { data: undefined as unknown, isLoading: false, error: null as unknown },
  detailProps: { current: null as any },
}));

vi.mock("react-router-dom", () => ({ useParams: () => ({ id: "10000000-0000-4000-8000-000000000001" }), useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: useQueryMock }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ lang: "en", dir: "ltr", t: (_ar: string, en: string) => en }) }));
vi.mock("@/contexts/AuthContext", async () => {
  const { createContext } = await import("react");
  return { AuthContext: createContext(undefined), useAuth: () => ({ user: { id: "20000000-0000-4000-8000-000000000001" } }) };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/features/tournament/api/registrationQueries", () => ({ fetchRegistrationState: vi.fn(), fetchTournamentRoster: rosterFetchMock }));
vi.mock("@/hooks/useTournamentRealtime", () => ({ useTournamentRealtime: vi.fn() }));
vi.mock("@/components/BottomNav", () => ({ default: () => null }));
vi.mock("@/components/tournament/RegisterPanel", () => ({ default: () => null }));
vi.mock("@/components/tournament/PrizePodium", () => ({ default: () => null }));
vi.mock("@/components/tournament/BracketView", () => ({ default: () => null }));
vi.mock("@/components/tournament/MatchRow", () => ({ default: () => null }));
vi.mock("@/components/tournament/MatchDetailSheet", () => ({ default: () => null }));
vi.mock("@/components/player/FreeAgentMarketplace", () => ({ default: () => null }));
vi.mock("@/components/tournament/TeamDetailSheet", () => ({ default: (props: any) => { detailProps.current = props; return props.open ? <div>{props.footballRosterError ? "Football detail error" : `Football detail rows ${props.footballRoster?.length ?? 0}`}</div> : null; } }));
vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children }: any) => <div>{children}</div>,
  TabsList: ({ children }: any) => <div>{children}</div>,
  TabsTrigger: ({ children }: any) => <button type="button">{children}</button>,
  TabsContent: ({ children }: any) => <div>{children}</div>,
}));

const tournamentId = "10000000-0000-4000-8000-000000000001";
const teamId = "30000000-0000-4000-8000-000000000001";
const tournament = {
  id: tournamentId,
  name_ar: null,
  name_en: "Football Cup",
  status: "upcoming",
  registration_open: true,
  registration_deadline: null,
  sport: { key: "football", name_ar: null, name_en: "Football" },
  gender_division: "male",
  starts_on: null,
  ends_on: null,
  max_teams: 16,
  team_size: 11,
  description_ar: null,
  description_en: null,
  rules_ar: null,
  rules_en: null,
};
const team = { id: teamId, name: "Titans XI", crest_url: null, captain_user_id: null, version: 2 };
const roster = Array.from({ length: 16 }, (_, index) => ({
  entry_kind: "participant",
  entry_id: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  athlete_id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  user_id: `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  tournament_id: tournamentId,
  team_id: teamId,
  full_name_ar: null,
  full_name_en: `Member ${index + 1}`,
  avatar_url: null,
  team_role: index < 14 ? "substitute" : index === 14 ? "coach" : "manager",
  position: index < 14 ? (index === 0 ? "GK" : "CB") : null,
  activation_status: "active",
  rostered_at: "2026-07-18T00:00:00Z",
}));

describe("TournamentDetailPage Football roster projection", () => {
  beforeEach(() => {
    detailProps.current = null;
    rosterFetchMock.mockReset().mockResolvedValue(roster);
    rosterRefetchMock.mockReset();
    rosterQueryState.data = roster;
    rosterQueryState.isLoading = false;
    rosterQueryState.error = null;
    useQueryMock.mockReset().mockImplementation((options: { queryKey: readonly unknown[] }) => {
      const key = options.queryKey;
      let data: unknown;
      if (JSON.stringify(key) === JSON.stringify(tournamentKeys.tournament(tournamentId))) data = tournament;
      else if (JSON.stringify(key) === JSON.stringify(tournamentKeys.teams(tournamentId))) data = [team];
      else if (JSON.stringify(key) === JSON.stringify(tournamentKeys.roster(tournamentId))) return { ...rosterQueryState, refetch: rosterRefetchMock };
      else if (JSON.stringify(key) === JSON.stringify(tournamentKeys.registration(tournamentId))) data = { allowedActions: [] };
      else data = [];
      return { data, isLoading: false, error: null, refetch: vi.fn() };
    });
  });

  it("enables one tournament-scoped combined roster query, disables the participant query, and passes team rows to detail", async () => {
    render(<TournamentDetailPage />);

    const rosterOptions = useQueryMock.mock.calls.map(([options]) => options).find((options) => JSON.stringify(options.queryKey) === JSON.stringify(tournamentKeys.roster(tournamentId)));
    const participantOptions = useQueryMock.mock.calls.map(([options]) => options).find((options) => JSON.stringify(options.queryKey) === JSON.stringify(tournamentKeys.participants(tournamentId)));
    expect(rosterOptions.enabled).toBe(true);
    expect(participantOptions.enabled).toBe(false);
    await rosterOptions.queryFn();
    expect(rosterFetchMock).toHaveBeenCalledTimes(1);

    expect(screen.getByText("14/14")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "View team Titans XI" }));
    expect(screen.getByText("Football detail rows 16")).toBeVisible();
    expect(detailProps.current.footballRoster).toHaveLength(16);
  });

  it("shows a loading roster count instead of a false 0/14", () => {
    rosterQueryState.data = undefined;
    rosterQueryState.isLoading = true;
    render(<TournamentDetailPage />);
    expect(screen.getByText("Loading roster")).toBeVisible();
    expect(screen.queryByText("0/14")).not.toBeInTheDocument();
  });

  it("shows a retryable roster error and passes that state into team detail", () => {
    rosterQueryState.data = undefined;
    rosterQueryState.error = new Error("offline");
    render(<TournamentDetailPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load team rosters");
    expect(screen.queryByText("0/14")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(rosterRefetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "View team Titans XI" }));
    expect(screen.getByText("Football detail error")).toBeVisible();
  });
});
