import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { FootballRosterCandidate } from "@/features/tournament/api/contracts";
import FootballAthletePicker from "./FootballAthletePicker";
import FootballRosterBuilder from "./FootballRosterBuilder";

const { candidatesMock, registerFootballTeamMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  candidatesMock: vi.fn(),
  registerFootballTeamMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock("@/features/tournament/api/registrationQueries", () => ({ fetchFootballRosterCandidates: candidatesMock }));
vi.mock("@/features/tournament/api/registrationCommands", () => ({
  createRegistrationCommands: () => ({ registerFootballTeam: registerFootballTeamMock }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }));

const tournamentId = "10000000-0000-4000-8000-000000000001";
const tournament = { id: tournamentId, sport: { key: "football" } };

function athleteId(index: number) {
  return `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function candidate(index: number, overrides: Partial<FootballRosterCandidate> = {}): FootballRosterCandidate {
  return {
    athlete_id: athleteId(index),
    user_id: index % 2 ? athleteId(index + 100) : null,
    full_name_ar: `لاعب ${index}`,
    full_name_en: `Candidate ${index}`,
    avatar_url: null,
    activated: index % 2 === 1,
    position: index === 1 ? "GK" : index <= 14 ? "CM" : null,
    secondary_position: null,
    availability_status: "available",
    ...overrides,
  };
}

function createClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
}

function renderWithProviders(ui: React.ReactNode, language: "ar" | "en" = "en") {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: { getItem: () => language, setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() },
  });
  const client = createClient();
  return {
    client,
    ...render(<QueryClientProvider client={client}><LanguageProvider>{ui}</LanguageProvider></QueryClientProvider>),
  };
}

async function reachPlayers(user: ReturnType<typeof userEvent.setup>, role: "Player" | "Coach" | "Manager" = "Manager") {
  await user.type(screen.getByRole("textbox", { name: "Team name" }), "Titans XI");
  await user.click(screen.getByRole("radio", { name: role }));
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByRole("heading", { name: "Choose players" })).toBeVisible();
}

async function completeManagerRoster(user: ReturnType<typeof userEvent.setup>) {
  await reachPlayers(user);
  for (let index = 1; index <= 14; index += 1) {
    await user.click(await screen.findByRole("button", { name: `Add Candidate ${index}` }));
  }
  expect(screen.getByText("Players 14/14")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByRole("heading", { name: "Staff and review" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Add Candidate 15" }));
}

describe("FootballRosterBuilder", () => {
  beforeEach(() => {
    candidatesMock.mockReset().mockResolvedValue(Array.from({ length: 15 }, (_, index) => candidate(index + 1)));
    registerFootballTeamMock.mockReset().mockResolvedValue({
      team: { id: athleteId(500), owner_user_id: athleteId(501), version: 0 },
      roster: [],
      counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 7 },
    });
    toastSuccessMock.mockReset();
    toastErrorMock.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it("shows exact remaining places for every creator role and only asks Players for a position", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByText("Players remaining 13 · Coach 1 · Manager 1")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Your position" })).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "Coach" }));
    expect(screen.getByText("Players remaining 14 · Coach 0 · Manager 1")).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Your position" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Manager" }));
    expect(screen.getByText("Players remaining 14 · Coach 1 · Manager 0")).toBeVisible();
  });

  it("blocks invalid navigation and focuses the first failing field", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn()} onCancel={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("textbox", { name: "Team name" })).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a team name");

    await user.type(screen.getByRole("textbox", { name: "Team name" }), "Titans XI");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("combobox", { name: "Your position" })).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Team and your role" })).toBeVisible();
  });

  it("announces the step and roster requirements with accessible live status", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByRole("listitem", { current: "step" })).toHaveAccessibleName("Team and role");
    await user.selectOptions(screen.getByRole("combobox", { name: "Your position" }), "GK");
    await user.type(screen.getByRole("textbox", { name: "Team name" }), "Titans XI");
    await user.click(screen.getByRole("button", { name: "Next" }));

    const live = screen.getByRole("status");
    expect(live).toHaveTextContent("Players 1/14");
    expect(live).toHaveTextContent("Goalkeeper ready");
  });

  it("requires confirmation before changing creator role and clears downstream selections", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn()} onCancel={vi.fn()} />);
    await reachPlayers(user);
    await user.click(await screen.findByRole("button", { name: "Add Candidate 1" }));
    expect(screen.getByText("Players 1/14")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("radio", { name: "Coach" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Changing your role clears the selected roster");
    await user.click(screen.getByRole("button", { name: "Reset roster and change role" }));
    expect(screen.getByText("Players remaining 14 · Coach 0 · Manager 1")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Players 0/14")).toBeVisible();
  });

  it("builds 14 players, one coach and one manager, including inactive athletes, then submits once", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={onCreated} onCancel={vi.fn()} />);
    await completeManagerRoster(user);

    expect(screen.getByText("Players 14/14")).toBeVisible();
    expect(screen.getByText("Coach 1/1")).toBeVisible();
    expect(screen.getByText("Manager 1/1")).toBeVisible();
    expect(screen.getByText("Goalkeeper ready")).toBeVisible();
    expect(screen.getAllByText("Account not activated yet").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Register team" }));
    await waitFor(() => expect(registerFootballTeamMock).toHaveBeenCalledTimes(1));
    const payload = registerFootballTeamMock.mock.calls[0][0];
    expect(payload).toMatchObject({ tournamentId, teamName: "Titans XI", creatorRole: "manager", creatorPosition: null });
    expect(payload.selections).toHaveLength(15);
    expect(new Set(payload.selections.map((selection: { athleteId: string }) => selection.athleteId))).toHaveLength(15);
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("preserves the completed review after a server failure", async () => {
    const user = userEvent.setup();
    registerFootballTeamMock.mockRejectedValueOnce(new Error("FAWZ_ATHLETE_ALREADY_REGISTERED"));
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn()} onCancel={vi.fn()} />);
    await completeManagerRoster(user);
    await user.click(screen.getByRole("button", { name: "Register team" }));

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Staff and review" })).toBeVisible();
    expect(screen.getByText("Players 14/14")).toBeVisible();
    expect(screen.getByRole("button", { name: "Register team" })).toBeEnabled();
  });

  it("disables draft and navigation controls during the atomic registration request", async () => {
    const user = userEvent.setup();
    let resolveRegistration!: (value: unknown) => void;
    registerFootballTeamMock.mockReturnValueOnce(new Promise((resolve) => { resolveRegistration = resolve; }));
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn().mockResolvedValue(undefined)} onCancel={vi.fn()} />);
    await completeManagerRoster(user);
    await user.click(screen.getByRole("button", { name: "Register team" }));

    expect(screen.getByRole("button", { name: "Registering team…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Candidate 15" })).toBeDisabled();

    resolveRegistration({ team: { id: athleteId(500), owner_user_id: athleteId(501), version: 0 }, roster: [], counts: { players: 14, coaches: 1, managers: 1, total: 16, inactive: 7 } });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Team and your role" })).toBeVisible());
    expect(registerFootballTeamMock).toHaveBeenCalledTimes(1);
  });

  it("provides Arabic accessible names for role, search, position and navigation", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FootballRosterBuilder tournament={tournament} onCreated={vi.fn()} onCancel={vi.fn()} />, "ar");
    expect(screen.getByRole("radio", { name: "لاعب" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "مركزك" })).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "اسم الفريق" }), "فريق إلم");
    await user.selectOptions(screen.getByRole("combobox", { name: "مركزك" }), "GK");
    await user.click(screen.getByRole("button", { name: "التالي" }));
    expect(screen.getByRole("searchbox", { name: "ابحث عن لاعب" })).toBeVisible();
    expect(screen.getByRole("button", { name: "السابق" })).toBeVisible();
  });
});

describe("FootballAthletePicker", () => {
  beforeEach(() => candidatesMock.mockReset());

  afterEach(() => vi.useRealTimers());

  it("waits 300ms before search and paginates by the final athlete id", async () => {
    const firstPage = Array.from({ length: 20 }, (_, index) => candidate(index + 1));
    candidatesMock.mockImplementation((...args: unknown[]) => {
      const input = args[1] as { afterAthleteId: string | null } | undefined;
      return Promise.resolve(input?.afterAthleteId ? [candidate(21)] : firstPage);
    });
    renderWithProviders(<FootballAthletePicker tournamentId={tournamentId} role="player" selectedAthleteIds={new Set()} onSelect={vi.fn()} />);
    expect(await screen.findByText("Candidate 1")).toBeVisible();
    candidatesMock.mockClear();

    const user = userEvent.setup();
    await user.type(screen.getByRole("searchbox", { name: "Search athletes" }), "Nora");
    await act(async () => { await new Promise((resolve) => window.setTimeout(resolve, 250)); });
    expect(candidatesMock).not.toHaveBeenCalled();
    await waitFor(() => expect(candidatesMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ search: "Nora", afterAthleteId: null, pageSize: 20 })));
    expect(await screen.findByText("Candidate 1")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Load more athletes" }));
    expect(await screen.findByText("Candidate 21")).toBeVisible();
    expect(candidatesMock).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ afterAthleteId: athleteId(20) }));
  });

  it("never preselects an unknown saved position and disables unavailable, duplicate and selected athletes", async () => {
    const onSelect = vi.fn();
    candidatesMock.mockResolvedValue([
      candidate(31, { full_name_en: "Unknown Position", position: "SW" as never }),
      candidate(32, { full_name_en: "Already Registered", availability_status: "registered" }),
      candidate(33, { full_name_en: "Reserved Athlete", availability_status: "reserved" }),
      candidate(34, { full_name_en: "Selected Athlete" }),
      candidate(34, { full_name_en: "Selected Athlete duplicate row" }),
    ]);
    renderWithProviders(<FootballAthletePicker tournamentId={tournamentId} role="player" selectedAthleteIds={new Set([athleteId(34)])} onSelect={onSelect} />);

    const unknown = await screen.findByRole("article", { name: "Unknown Position" });
    expect(within(unknown).getByRole("combobox", { name: "Position for Unknown Position" })).toHaveValue("");
    expect(within(unknown).getByRole("button", { name: "Add Unknown Position" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Already Registered" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Reserved Athlete" })).toBeDisabled();
    expect(screen.getAllByRole("article", { name: /Selected Athlete/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Add Selected Athlete" })).toBeDisabled();
    expect(screen.queryByText(/@|phone|athlete number/i)).not.toBeInTheDocument();
  });

  it("requires a position for Player but not for staff and uses neutral activation language", async () => {
    const onSelect = vi.fn();
    candidatesMock.mockResolvedValue([candidate(40, { full_name_en: "Inactive Athlete", activated: false, position: null })]);
    const view = renderWithProviders(<FootballAthletePicker tournamentId={tournamentId} role="player" selectedAthleteIds={new Set()} onSelect={onSelect} />);
    expect(await screen.findByText("Account not activated yet")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add Inactive Athlete" })).toBeDisabled();

    view.rerender(<QueryClientProvider client={view.client}><LanguageProvider><FootballAthletePicker tournamentId={tournamentId} role="coach" selectedAthleteIds={new Set()} onSelect={onSelect} /></LanguageProvider></QueryClientProvider>);
    await userEvent.click(await screen.findByRole("button", { name: "Add Inactive Athlete" }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ athlete_id: athleteId(40) }), null);
  });
});
