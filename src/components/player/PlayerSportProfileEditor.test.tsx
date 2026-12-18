import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import PlayerSportProfileEditor from "./PlayerSportProfileEditor";

const { fromMock, upsertMock, maybeSingleMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  upsertMock: vi.fn(),
  maybeSingleMock: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "10000000-0000-4000-8000-000000000001" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: fromMock } }));

function renderEditor(sportKey: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <PlayerSportProfileEditor sportId="20000000-0000-4000-8000-000000000001" sportKey={sportKey} />
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("PlayerSportProfileEditor free-market preference", () => {
  beforeEach(() => {
    const selectBuilder: any = { eq: vi.fn(() => selectBuilder), maybeSingle: maybeSingleMock };
    maybeSingleMock.mockReset().mockResolvedValue({ data: { position: "RIGHT", secondary_position: null, skill_level: 3, years_playing: 1, availability: [], bio: null, looking_for_team: true } });
    upsertMock.mockReset().mockResolvedValue({ error: null });
    fromMock.mockReset().mockReturnValue({ select: vi.fn(() => selectBuilder), upsert: upsertMock });
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
  });

  it("shows the Looking for a team toggle for Football", () => {
    renderEditor("football");
    expect(screen.getByText("Looking for a team")).toBeVisible();
  });

  it.each([
    "padel",
    "tennis",
    "volleyball",
    "cricket",
    "table_tennis",
    "esports_fifa",
    "esports_tekken",
  ])("hides the free-market toggle for %s", (sportKey) => {
    renderEditor(sportKey);
    expect(screen.queryByText("Looking for a team")).not.toBeInTheDocument();
  });

  it("forces looking_for_team false when a non-Football profile is saved", async () => {
    renderEditor("padel");
    const save = screen.getByRole("button", { name: "Save profile" });
    await waitFor(() => expect(save).toBeEnabled());

    fireEvent.click(save);

    await waitFor(() => expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      sport_id: "20000000-0000-4000-8000-000000000001",
      looking_for_team: false,
    }), { onConflict: "user_id,sport_id" }));
  });

  it("allows a new Tekken profile to save with a null position", async () => {
    maybeSingleMock.mockResolvedValue({ data: null });
    renderEditor("esports_tekken");
    const save = screen.getByRole("button", { name: "Save profile" });

    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    await waitFor(() => expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      position: null,
      looking_for_team: false,
    }), { onConflict: "user_id,sport_id" }));
  });

  it("requires a position for a new Football profile", () => {
    maybeSingleMock.mockResolvedValue({ data: null });
    renderEditor("football");

    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();
  });

  it("waits for the existing profile before enabling save and preserves the loaded fields", async () => {
    let resolveLookup!: (value: unknown) => void;
    maybeSingleMock.mockReturnValue(new Promise((resolve) => {
      resolveLookup = resolve;
    }));
    renderEditor("padel");
    const save = screen.getByRole("button", { name: "Save profile" });

    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(upsertMock).not.toHaveBeenCalled();

    await act(async () => {
      resolveLookup({
        data: {
          position: "RIGHT",
          secondary_position: "LEFT",
          skill_level: 5,
          years_playing: 8,
          availability: ["weekends", "evenings"],
          bio: "Loaded player bio",
          looking_for_team: true,
        },
        error: null,
      });
    });

    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    await waitFor(() => expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      position: "RIGHT",
      secondary_position: "LEFT",
      skill_level: 5,
      years_playing: 8,
      availability: ["weekends", "evenings"],
      bio: "Loaded player bio",
      looking_for_team: false,
    }), { onConflict: "user_id,sport_id" }));
  });

  it("keeps save disabled on lookup errors and retries without exposing backend details", async () => {
    maybeSingleMock
      .mockResolvedValueOnce({ data: null, error: { message: "private schema detail" } })
      .mockResolvedValueOnce({ data: null, error: null });
    renderEditor("padel");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load your sport profile");
    expect(alert).not.toHaveTextContent("private schema detail");
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(maybeSingleMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save profile" })).toBeEnabled());
  });
});
