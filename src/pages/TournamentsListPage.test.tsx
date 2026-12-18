import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TournamentsListPage from "./TournamentsListPage";

const navigate = vi.hoisted(() => vi.fn());
const fetchTournaments = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-router-dom")>(),
  useNavigate: () => navigate,
}));
vi.mock("@/contexts/LanguageContext", () => ({
  useLanguage: () => ({ lang: "en", dir: "ltr", t: (_ar: string, en: string) => en }),
}));
vi.mock("@/components/BottomNav", () => ({ default: () => null }));
vi.mock("@/hooks/useTournamentRealtime", () => ({ useTournamentRealtime: () => undefined }));
vi.mock("@/features/tournament/api/queries", () => ({
  fetchTournaments,
  fetchMatchFeed: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }),
  },
}));

const tournaments = [
  { id: "10000000-0000-4000-8000-000000000001", name_en: "Football Cup", name_ar: null, status: "upcoming", registration_open: false, gender_division: "male", starts_on: null, ends_on: null, sport: { key: "football", name_en: "Football", name_ar: "كرة القدم" } },
  { id: "10000000-0000-4000-8000-000000000002", name_en: "FIFA Men", name_ar: null, status: "upcoming", registration_open: true, gender_division: "male", starts_on: null, ends_on: null, sport: { key: "esports_fifa", name_en: "eSports — FIFA", name_ar: "إي سبورتس - فيفا" } },
  { id: "10000000-0000-4000-8000-000000000003", name_en: "FIFA Women", name_ar: null, status: "upcoming", registration_open: true, gender_division: "female", starts_on: null, ends_on: null, sport: { key: "esports_fifa", name_en: "eSports — FIFA", name_ar: "إي سبورتس - فيفا" } },
  { id: "10000000-0000-4000-8000-000000000004", name_en: "Tekken Men", name_ar: null, status: "in_progress", registration_open: false, gender_division: "male", starts_on: null, ends_on: null, sport: { key: "esports_tekken", name_en: "eSports — Tekken", name_ar: "إي سبورتس - تيكن" } },
  { id: "10000000-0000-4000-8000-000000000005", name_en: "Tekken Women", name_ar: null, status: "completed", registration_open: false, gender_division: "female", starts_on: null, ends_on: null, sport: { key: "esports_tekken", name_en: "eSports — Tekken", name_ar: "إي سبورتس - تيكن" } },
];

describe("TournamentsListPage eSports family", () => {
  beforeEach(() => {
    navigate.mockReset();
    fetchTournaments.mockResolvedValue(tournaments);
  });

  it("groups FIFA and Tekken visually while preserving four tournament identities", async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><TournamentsListPage /></QueryClientProvider>);

    const headings = await screen.findAllByRole("heading", { name: "eSports" });
    expect(headings).toHaveLength(1);
    const eSportsFamily = headings[0].closest("section");
    expect(eSportsFamily).not.toBeNull();

    const expected = [
      ["FIFA Men", tournaments[1].id],
      ["FIFA Women", tournaments[2].id],
      ["Tekken Men", tournaments[3].id],
      ["Tekken Women", tournaments[4].id],
    ] as const;
    for (const [name, id] of expected) {
      const button = screen.getByRole("button", { name: new RegExp(name) });
      await user.click(button);
      expect(navigate).toHaveBeenLastCalledWith(`/tournaments/${id}`);
    }

    expect(within(eSportsFamily!).getAllByLabelText("Men")).toHaveLength(2);
    expect(within(eSportsFamily!).getAllByLabelText("Women")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Football Cup/ })).toBeInTheDocument();
  });
});
