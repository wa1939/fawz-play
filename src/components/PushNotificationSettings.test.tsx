import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import PushNotificationSettings from "./PushNotificationSettings";

const { hookMock } = vi.hoisted(() => ({ hookMock: vi.fn() }));

vi.mock("@/hooks/usePushNotifications", () => ({
  usePushNotifications: () => hookMock(),
}));

const enable = vi.fn();
const disable = vi.fn();
const refresh = vi.fn();
const storageValues = new Map<string, string>();
const storageMock = {
  getItem: (key: string) => storageValues.get(key) ?? null,
  setItem: (key: string, value: string) => storageValues.set(key, value),
  removeItem: (key: string) => storageValues.delete(key),
  clear: () => storageValues.clear(),
};

function pushState(overrides: Record<string, unknown> = {}) {
  return {
    status: "disabled",
    busy: false,
    error: null,
    enable,
    disable,
    refresh,
    isIos: false,
    isStandalone: false,
    ...overrides,
  };
}

function renderSettings(onInstallRequest = vi.fn()) {
  return {
    onInstallRequest,
    ...render(
      <LanguageProvider>
        <PushNotificationSettings onInstallRequest={onInstallRequest} />
      </LanguageProvider>,
    ),
  };
}

describe("PushNotificationSettings", () => {
  beforeEach(() => {
    storageMock.clear();
    storageMock.setItem("fawz-lang", "en");
    Object.defineProperty(window, "localStorage", { configurable: true, value: storageMock });
    enable.mockReset().mockResolvedValue(true);
    disable.mockReset().mockResolvedValue(true);
    refresh.mockReset().mockResolvedValue(undefined);
    hookMock.mockReset().mockReturnValue(pushState());
  });

  it("enables push through the persistent subscription hook", () => {
    renderSettings();

    expect(screen.getByText("Alerts are off")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Enable notifications" }));

    expect(enable).toHaveBeenCalledOnce();
  });

  it("shows an enabled state and lets the athlete unsubscribe", () => {
    hookMock.mockReturnValue(pushState({ status: "enabled" }));
    renderSettings();

    expect(screen.getByText("Alerts are on")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Turn off notifications" }));

    expect(disable).toHaveBeenCalledOnce();
  });

  it.each([
    ["loading", "Checking notification settings"],
    ["denied", "Blocked in browser settings"],
    ["unsupported", "Push notifications are not supported on this device"],
  ])("presents the %s state without an unsafe action", (status, message) => {
    hookMock.mockReturnValue(pushState({ status }));
    renderSettings();

    expect(screen.getByText(message)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Enable notifications" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn off notifications" })).not.toBeInTheDocument();
  });

  it("sends iOS athletes to the preserved installation guidance", () => {
    hookMock.mockReturnValue(pushState({ status: "ios-needs-install", isIos: true }));
    const { onInstallRequest } = renderSettings();

    expect(screen.getByText("Install the app first on iPhone or iPad")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "View install steps" }));

    expect(onInstallRequest).toHaveBeenCalledOnce();
  });

  it("announces a recoverable update error and retries the relevant action", () => {
    hookMock.mockReturnValue(pushState({ error: "enable" }));
    renderSettings();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t enable notifications. Try again.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(enable).toHaveBeenCalledOnce();
  });

  it("disables actions and exposes progress while an update is running", () => {
    hookMock.mockReturnValue(pushState({ busy: true, pendingAction: "enable" }));
    renderSettings();

    expect(screen.getByRole("button", { name: "Enabling notifications" })).toBeDisabled();
  });
});
