import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { onboardingKey } from "@/lib/onboarding";
import ProfilePage from "./ProfilePage";

const userId = "10000000-0000-4000-8000-000000000001";
const footballId = "20000000-0000-4000-8000-000000000001";
const padelId = "30000000-0000-4000-8000-000000000001";
const storageValues = new Map<string, string>();
const storageMock = {
  getItem: (key: string) => storageValues.get(key) ?? null,
  setItem: (key: string, value: string) => storageValues.set(key, value),
  removeItem: (key: string) => storageValues.delete(key),
  clear: () => storageValues.clear(),
};

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: userId, email: "returning@example.com" },
    profile: { full_name_ar: null, full_name_en: "Returning Athlete", avatar_url: null },
    signOut: vi.fn(),
    refreshProfile: vi.fn(),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock("@/components/BottomNav", () => ({ default: () => null }));
vi.mock("@/components/QRBadge", () => ({ default: () => <div>Athlete QR</div> }));
vi.mock("@/components/player/PlayerSportProfileEditor", () => ({ default: () => <div>Profile editor</div> }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["sports_list"], [
    { id: footballId, key: "football", name_ar: "كرة القدم", name_en: "Football", icon: "⚽" },
    { id: padelId, key: "padel", name_ar: "بادل", name_en: "Padel", icon: "🎾" },
  ]);
  client.setQueryData(["my_sport_profiles", userId], [
    { sport_id: footballId, position: "GK", skill_level: 3, looking_for_team: true },
    { sport_id: padelId, position: "RIGHT", skill_level: 3, looking_for_team: true },
  ]);
  client.setQueryData(["my_invites", userId], []);
  client.setQueryData(["my_regs", userId], []);

  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={["/profile"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/notifications" element={<div>Push notification settings</div>} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("ProfilePage returning athlete controls", () => {
  beforeEach(() => {
    storageMock.clear();
    storageMock.setItem("fawz-lang", "en");
    storageMock.setItem(onboardingKey(userId), "1");
    Object.defineProperty(window, "localStorage", { configurable: true, value: storageMock });
  });

  it("keeps install and notification access after onboarding and hides non-Football availability", async () => {
    renderPage();

    expect(screen.getAllByText(/Available to teams/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Padel/ }));
    expect(screen.queryByText("Available")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Install as app/ }));
    expect(await screen.findByRole("heading", { name: "Install the app" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Install the app" })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText("Push notification settings")).toBeVisible();
  });
});
