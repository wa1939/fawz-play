import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import NotificationsPage from "./NotificationsPage";

const { enableMock } = vi.hoisted(() => ({ enableMock: vi.fn() }));
const userId = "10000000-0000-4000-8000-000000000001";
const storageValues = new Map<string, string>();
const storageMock = {
  getItem: (key: string) => storageValues.get(key) ?? null,
  setItem: (key: string, value: string) => storageValues.set(key, value),
  removeItem: (key: string) => storageValues.delete(key),
  clear: () => storageValues.clear(),
};

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: userId } }) }));
vi.mock("@/components/BottomNav", () => ({ default: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/hooks/usePushNotifications", () => ({
  usePushNotifications: () => ({
    status: "disabled",
    busy: false,
    pendingAction: null,
    error: null,
    enable: enableMock,
    disable: vi.fn(),
    refresh: vi.fn(),
    isIos: false,
    isStandalone: false,
  }),
}));

describe("NotificationsPage settings", () => {
  beforeEach(() => {
    storageMock.clear();
    storageMock.setItem("fawz-lang", "en");
    Object.defineProperty(window, "localStorage", { configurable: true, value: storageMock });
    enableMock.mockReset().mockResolvedValue(true);
  });

  it("keeps persistent push controls beside the in-app feed for returning athletes", () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(["notifications_list"], []);
    client.setQueryData(["my_reads", userId], new Set<string>());

    render(
      <QueryClientProvider client={client}>
        <LanguageProvider>
          <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <NotificationsPage />
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByRole("heading", { name: "Push notifications" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Enable notifications" }));
    expect(enableMock).toHaveBeenCalledOnce();
    expect(screen.getByText("You're all caught up")).toBeVisible();
  });
});
