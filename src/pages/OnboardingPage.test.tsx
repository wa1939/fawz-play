import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { onboardingKey } from "@/lib/onboarding";
import OnboardingPage from "./OnboardingPage";

const { fromMock, profileUpdateEqMock, profileUpsertMock, pushEnableMock, refreshProfileMock, toastMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  profileUpdateEqMock: vi.fn(),
  profileUpsertMock: vi.fn(),
  pushEnableMock: vi.fn(),
  refreshProfileMock: vi.fn(),
  toastMock: vi.fn(),
}));

const userId = "10000000-0000-4000-8000-000000000001";
const footballId = "20000000-0000-4000-8000-000000000001";
const padelId = "30000000-0000-4000-8000-000000000001";
const tekkenId = "40000000-0000-4000-8000-000000000001";
const bowlingId = "50000000-0000-4000-8000-000000000001";
const sports = [
  { id: footballId, key: "football", name_ar: "كرة القدم", name_en: "Football", icon: "⚽" },
  { id: padelId, key: "padel", name_ar: "بادل", name_en: "Padel", icon: "🎾" },
  { id: tekkenId, key: "esports_tekken", name_ar: "تيكن", name_en: "Tekken", icon: "🎮" },
  { id: bowlingId, key: "bowling", name_ar: "البولينج", name_en: "Bowling", icon: "🎳" },
];
const storageValues = new Map<string, string>();
const storageMock = {
  getItem: (key: string) => storageValues.get(key) ?? null,
  setItem: (key: string, value: string) => storageValues.set(key, value),
  removeItem: (key: string) => storageValues.delete(key),
  clear: () => storageValues.clear(),
};

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: userId }, profile: null, refreshProfile: refreshProfileMock }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: fromMock } }));
vi.mock("@/components/FawzLogo", () => ({ default: () => <div>Fawz</div> }));
vi.mock("@/hooks/use-toast", () => ({ toast: toastMock }));
vi.mock("@/hooks/usePushNotifications", () => ({
  usePushNotifications: () => ({
    status: "disabled",
    busy: false,
    pendingAction: null,
    error: null,
    enable: pushEnableMock,
    disable: vi.fn(),
    refresh: vi.fn(),
    isIos: false,
    isStandalone: false,
  }),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter
          initialEntries={["/onboarding"]}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <Routes>
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/home" element={<div>Athlete home</div>} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("OnboardingPage completion controls", () => {
  beforeEach(() => {
    storageMock.clear();
    storageMock.setItem("fawz-lang", "en");
    Object.defineProperty(window, "localStorage", { configurable: true, value: storageMock });
    pushEnableMock.mockReset().mockResolvedValue(true);
    refreshProfileMock.mockReset().mockResolvedValue(undefined);
    toastMock.mockReset();
    profileUpdateEqMock.mockReset().mockResolvedValue({ error: null });
    profileUpsertMock.mockReset().mockResolvedValue({ error: null });
    fromMock.mockReset().mockImplementation((table: string) => {
      if (table === "sports") return { select: vi.fn(() => ({ order: vi.fn().mockResolvedValue({ data: sports }) })) };
      if (table === "profiles") return { update: vi.fn(() => ({ eq: profileUpdateEqMock })) };
      if (table === "player_sport_profiles") return { upsert: profileUpsertMock };
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  async function reachSportsStep() {
    fireEvent.change(screen.getByPlaceholderText("Abdullah"), { target: { value: "New Athlete" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("button", { name: /Football/ });
  }

  async function reachFinalStep() {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Let's play" })).toBeVisible());
  }

  it("keeps notification and install controls optional and saves free-market preference for Football only", async () => {
    renderPage();
    await reachSportsStep();

    expect(screen.queryByRole("button", { name: /Bowling/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Football/ }));
    fireEvent.click(screen.getByRole("button", { name: "Goalkeeper" }));
    fireEvent.click(screen.getByRole("button", { name: /Padel/ }));
    fireEvent.click(screen.getByRole("button", { name: "Right side" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Enable notifications/ })).toBeVisible();
      expect(screen.getByRole("button", { name: /Install as an app/ })).toBeVisible();
    });
    fireEvent.click(screen.getByRole("button", { name: /Enable notifications/ }));
    await waitFor(() => expect(pushEnableMock).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "Let's play" }));

    expect(await screen.findByText("Athlete home")).toBeVisible();
    expect(localStorage.getItem(onboardingKey(userId))).toBe("1");
    expect(profileUpsertMock).toHaveBeenCalledWith([
      expect.objectContaining({ sport_id: footballId, looking_for_team: true }),
      expect.objectContaining({ sport_id: padelId, looking_for_team: false }),
    ], { onConflict: "user_id,sport_id" });
  });

  it("saves a new Tekken profile with a null position and no free-market flag", async () => {
    renderPage();
    await reachSportsStep();
    fireEvent.click(screen.getByRole("button", { name: /Tekken/ }));
    await reachFinalStep();

    fireEvent.click(screen.getByRole("button", { name: "Let's play" }));

    await waitFor(() => expect(profileUpsertMock).toHaveBeenCalledWith([
      expect.objectContaining({ sport_id: tekkenId, position: null, looking_for_team: false }),
    ], { onConflict: "user_id,sport_id" }));
    expect(await screen.findByText("Athlete home")).toBeVisible();
  });

  it("requires a position only when Football is selected", async () => {
    renderPage();
    await reachSportsStep();
    fireEvent.click(screen.getByRole("button", { name: /Football/ }));

    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Goalkeeper" }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("does not complete onboarding when the athlete profile update fails", async () => {
    profileUpdateEqMock.mockResolvedValue({ error: { message: "relation private.profiles_secret does not exist" } });
    renderPage();
    await reachSportsStep();
    fireEvent.click(screen.getByRole("button", { name: /Tekken/ }));
    await reachFinalStep();

    fireEvent.click(screen.getByRole("button", { name: "Let's play" }));

    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({
      title: "Something went wrong",
      description: "We couldn’t complete the operation. Try again.",
      variant: "destructive",
    })));
    expect(localStorage.getItem(onboardingKey(userId))).toBeNull();
    expect(screen.queryByText("Athlete home")).not.toBeInTheDocument();
    expect(refreshProfileMock).not.toHaveBeenCalled();
    expect(JSON.stringify(toastMock.mock.calls)).not.toContain("private.profiles_secret");
  });

  it("does not complete onboarding when the sport-profile upsert fails", async () => {
    profileUpsertMock.mockResolvedValue({ error: { message: "FAWZ_VALIDATION_FAILED: private.player_sport_profiles" } });
    renderPage();
    await reachSportsStep();
    fireEvent.click(screen.getByRole("button", { name: /Tekken/ }));
    await reachFinalStep();

    fireEvent.click(screen.getByRole("button", { name: "Let's play" }));

    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({
      title: "Something went wrong",
      description: "Review the entered information and try again.",
      variant: "destructive",
    })));
    expect(localStorage.getItem(onboardingKey(userId))).toBeNull();
    expect(screen.queryByText("Athlete home")).not.toBeInTheDocument();
    expect(refreshProfileMock).not.toHaveBeenCalled();
    expect(JSON.stringify(toastMock.mock.calls)).not.toContain("private.player_sport_profiles");
  });
});
