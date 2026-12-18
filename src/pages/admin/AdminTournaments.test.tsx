import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminTournaments from "./AdminTournaments";

const fixtures = vi.hoisted(() => ({
  createTournament: vi.fn().mockResolvedValue({ id: "10000000-0000-4000-8000-000000000010" }),
  refetchCapabilities: vi.fn(),
  capabilitiesError: false,
  tournaments: [
    { id: "10000000-0000-4000-8000-000000000001", name_ar: null, name_en: "Football Men", status: "upcoming", registration_open: true, gender_division: "male", registration_policy: "team_only", season_year: 2026, sport: { key: "football", name_ar: "كرة القدم", name_en: "Football" } },
    { id: "10000000-0000-4000-8000-000000000002", name_ar: null, name_en: "Football Women", status: "upcoming", registration_open: true, gender_division: "female", registration_policy: "team_only", season_year: 2026, sport: { key: "football", name_ar: "كرة القدم", name_en: "Football" } },
  ],
  capabilities: [
    { sport_id: "20000000-0000-4000-8000-000000000001", sport_key: "football", name_ar: "كرة القدم", name_en: "Football", registration_policy: "team_or_free_agent", supports_female: false, rules_code: "football_balanced_league_playoffs" },
    { sport_id: "20000000-0000-4000-8000-000000000002", sport_key: "padel", name_ar: "البادل", name_en: "Padel", registration_policy: "team_only", supports_female: true, rules_code: "padel_groups_knockout" },
    { sport_id: "20000000-0000-4000-8000-000000000003", sport_key: "esports_tekken", name_ar: "إي سبورتس - تيكن", name_en: "eSports — Tekken", registration_policy: "individual", supports_female: true, rules_code: "generic_knockout" },
    { sport_id: "20000000-0000-4000-8000-000000000004", sport_key: "bowling", name_ar: "البولينج", name_en: "Bowling", registration_policy: "team_only", supports_female: true, rules_code: "manual_ranked_event" },
  ],
}));

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ lang: "en", t: (_ar: string, en: string) => en }) }));
vi.mock("@/components/AdminLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => queryKey[0] === "admin-tournaments-index" ? ({
    data: fixtures.tournaments, isPending: false, isError: false,
  }) : ({
    data: fixtures.capabilitiesError ? undefined : fixtures.capabilities,
    isPending: false,
    isError: fixtures.capabilitiesError,
    isFetching: false,
    refetch: fixtures.refetchCapabilities,
  }),
  useMutation: ({ mutationFn }: { mutationFn: () => unknown }) => ({ mutate: mutationFn, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/features/admin-tournament/AdminTournamentWorkspace", () => ({ AdminTournamentWorkspace: ({ sportName }: { sportName?: string }) => <div>Workspace sport: {sportName}</div> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/features/tournament/api/fixtureCommands", () => ({ createFixtureCommands: () => ({ createTournament: fixtures.createTournament }) }));

describe("AdminTournaments division control", () => {
  beforeEach(() => {
    fixtures.createTournament.mockClear();
    fixtures.refetchCapabilities.mockClear();
    fixtures.capabilitiesError = false;
  });

  it("filters divisions and keeps the sport visible when opening a workspace", () => {
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "Women" }));
    expect(screen.getByText("Football Women")).toBeInTheDocument();
    expect(screen.queryByText("Football Men")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Football Women/ }));
    expect(screen.getByText("Workspace sport: Football")).toBeInTheDocument();
  });

  it("derives available divisions and the read-only policy from server capabilities", () => {
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "New tournament" }));

    const sport = screen.getByRole("combobox", { name: "Sport" });
    const division = screen.getByRole("combobox", { name: "Tournament division" });
    expect(within(division).queryByRole("option", { name: "Women" })).not.toBeInTheDocument();
    expect(screen.getByText("Team or free player")).toBeInTheDocument();

    fireEvent.change(sport, { target: { value: fixtures.capabilities[1].sport_id } });
    expect(within(division).getByRole("option", { name: "Women" })).toBeInTheDocument();
    expect(screen.getByText("Team only")).toBeInTheDocument();

    fireEvent.change(division, { target: { value: "female" } });
    fireEvent.change(sport, { target: { value: fixtures.capabilities[0].sport_id } });
    expect(division).toHaveValue("male");
    expect(within(division).queryByRole("option", { name: "Women" })).not.toBeInTheDocument();

    fireEvent.change(sport, { target: { value: fixtures.capabilities[2].sport_id } });
    expect(screen.getByText("Individual")).toBeInTheDocument();
  });

  it("does not send server-owned registration policy fields when creating", () => {
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "New tournament" }));
    fireEvent.change(screen.getByPlaceholderText("English name"), { target: { value: "Server-owned policy" } });
    fireEvent.click(screen.getByRole("button", { name: "Create tournament" }));

    expect(fixtures.createTournament).toHaveBeenCalledOnce();
    const tournament = fixtures.createTournament.mock.calls[0][0].tournament;
    expect(tournament).not.toHaveProperty("registration_policy");
    expect(tournament).not.toHaveProperty("allow_free_agent");
  });

  it("creates Football with the server-owned Football rule by default", () => {
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "New tournament" }));
    fireEvent.change(screen.getByPlaceholderText("English name"), { target: { value: "Football 2027" } });
    fireEvent.click(screen.getByRole("button", { name: "Create tournament" }));

    expect(fixtures.createTournament).toHaveBeenCalledWith(expect.objectContaining({
      rulesCode: "football_balanced_league_playoffs",
      formatMeta: { team_count: 18, league_rounds: 5 },
      tournament: expect.objectContaining({
        sport_id: fixtures.capabilities[0].sport_id,
        gender_division: "male",
      }),
    }));
  });

  it("resets Padel women to Football men and submits the Football rule", () => {
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "New tournament" }));
    const sport = screen.getByRole("combobox", { name: "Sport" });
    const division = screen.getByRole("combobox", { name: "Tournament division" });

    fireEvent.change(sport, { target: { value: fixtures.capabilities[1].sport_id } });
    fireEvent.change(division, { target: { value: "female" } });
    fireEvent.change(sport, { target: { value: fixtures.capabilities[0].sport_id } });
    fireEvent.change(screen.getByPlaceholderText("English name"), { target: { value: "Football men" } });
    fireEvent.click(screen.getByRole("button", { name: "Create tournament" }));

    expect(fixtures.createTournament).toHaveBeenCalledWith(expect.objectContaining({
      rulesCode: "football_balanced_league_playoffs",
      tournament: expect.objectContaining({ gender_division: "male" }),
    }));
  });

  it("offers Bowling only as a women division and submits the ranked-event rule", () => {
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "New tournament" }));
    const sport = screen.getByRole("combobox", { name: "Sport" });
    const division = screen.getByRole("combobox", { name: "Tournament division" });

    fireEvent.change(sport, { target: { value: fixtures.capabilities[3].sport_id } });
    expect(division).toHaveValue("female");
    expect(within(division).queryByRole("option", { name: "Men" })).not.toBeInTheDocument();
    expect(within(division).getByRole("option", { name: "Women" })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("English name"), { target: { value: "Women's Bowling" } });
    fireEvent.click(screen.getByRole("button", { name: "Create tournament" }));
    expect(fixtures.createTournament).toHaveBeenCalledWith(expect.objectContaining({
      rulesCode: "manual_ranked_event",
      formatMeta: { score_label: "Points" },
      tournament: expect.objectContaining({
        sport_id: fixtures.capabilities[3].sport_id,
        gender_division: "female",
      }),
    }));
  });

  it("offers an explicit retry when sport capabilities fail to load", () => {
    fixtures.capabilitiesError = true;
    render(<AdminTournaments />);
    fireEvent.click(screen.getByRole("button", { name: "New tournament" }));

    expect(screen.getByText("Could not load sport capabilities")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry sport capabilities" }));
    expect(fixtures.refetchCapabilities).toHaveBeenCalledOnce();
  });
});
