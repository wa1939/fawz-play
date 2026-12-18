import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePushNotifications } from "./usePushNotifications";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: invokeMock } },
}));

const unsubscribeMock = vi.fn();
const subscribeMock = vi.fn();
const getSubscriptionMock = vi.fn();
const getRegistrationMock = vi.fn();
const registerMock = vi.fn();
const requestPermissionMock = vi.fn();

const subscription = {
  endpoint: "https://push.example/subscription",
  toJSON: () => ({ keys: { p256dh: "p256dh-key", auth: "auth-key" } }),
  getKey: vi.fn(),
  unsubscribe: unsubscribeMock,
};

const registration = {
  pushManager: {
    getSubscription: getSubscriptionMock,
    subscribe: subscribeMock,
  },
};

function setPermission(permission: NotificationPermission) {
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission, requestPermission: requestPermissionMock },
  });
}

describe("usePushNotifications", () => {
  beforeEach(() => {
    invokeMock.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
    unsubscribeMock.mockReset().mockResolvedValue(true);
    subscribeMock.mockReset().mockResolvedValue(subscription);
    getSubscriptionMock.mockReset().mockResolvedValue(null);
    getRegistrationMock.mockReset().mockResolvedValue(registration);
    registerMock.mockReset().mockResolvedValue(registration);
    requestPermissionMock.mockReset().mockResolvedValue("granted");
    setPermission("granted");
    Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() {} });
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 Chrome/126" });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "Win32" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 0 });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: getRegistrationMock,
        register: registerMock,
        ready: Promise.resolve(registration),
      },
    });
  });

  it("reconciles a remounted browser subscription with missing server persistence before reporting enabled", async () => {
    getSubscriptionMock.mockResolvedValue(subscription);

    const { result } = renderHook(() => usePushNotifications());

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("enabled"));
    expect(invokeMock).toHaveBeenCalledWith("save-push-subscription", {
      body: expect.objectContaining({
        endpoint: subscription.endpoint,
        p256dh: "p256dh-key",
        auth_key: "auth-key",
      }),
    });
  });

  it("does not report a remounted browser subscription as enabled when server reconciliation fails", async () => {
    getSubscriptionMock.mockResolvedValue(subscription);
    invokeMock.mockResolvedValue({ data: null, error: { message: "save failed" } });

    const { result } = renderHook(() => usePushNotifications());

    await waitFor(() => expect(result.current.status).toBe("disabled"));
    expect(result.current.error).toBe("detect");
    expect(unsubscribeMock).not.toHaveBeenCalled();
  });

  it("subscribes and saves the endpoint and keys before reporting enabled", async () => {
    invokeMock
      .mockResolvedValueOnce({ data: { publicKey: "AQAB" }, error: null })
      .mockResolvedValueOnce({ data: { ok: true }, error: null });
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.status).toBe("disabled"));

    let enabled = false;
    await act(async () => { enabled = await result.current.enable(); });

    expect(enabled).toBe(true);
    expect(subscribeMock).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(invokeMock).toHaveBeenLastCalledWith("save-push-subscription", {
      body: expect.objectContaining({
        endpoint: subscription.endpoint,
        p256dh: "p256dh-key",
        auth_key: "auth-key",
      }),
    });
    expect(result.current.status).toBe("enabled");
    expect(result.current.error).toBeNull();
  });

  it("rolls back a new browser subscription when persistence fails", async () => {
    invokeMock
      .mockResolvedValueOnce({ data: { publicKey: "AQAB" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "save failed" } });
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.status).toBe("disabled"));

    await act(async () => { await result.current.enable(); });

    expect(unsubscribeMock).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("disabled");
    expect(result.current.error).toBe("enable");
  });

  it("keeps an existing browser subscription enabled when refreshing its server record fails", async () => {
    getSubscriptionMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(subscription);
    invokeMock
      .mockResolvedValueOnce({ data: { publicKey: "AQAB" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "save failed" } });
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.status).toBe("disabled"));

    await act(async () => { await result.current.enable(); });

    expect(unsubscribeMock).not.toHaveBeenCalled();
    expect(result.current.status).toBe("enabled");
    expect(result.current.error).toBe("enable");
  });

  it("explains that modern iPadOS must install the PWA before push is available", async () => {
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Macintosh; Intel Mac OS X)" });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });

    const { result } = renderHook(() => usePushNotifications());

    await waitFor(() => expect(result.current.status).toBe("ios-needs-install"));
  });

  it("deletes the saved endpoint before unsubscribing locally", async () => {
    getSubscriptionMock.mockResolvedValue(subscription);
    invokeMock.mockResolvedValue({ data: { ok: true }, error: null });
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.status).toBe("enabled"));

    let disabled = false;
    await act(async () => { disabled = await result.current.disable(); });

    expect(disabled).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("save-push-subscription", {
      body: { endpoint: subscription.endpoint, unsubscribe: true },
    });
    expect(unsubscribeMock).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("disabled");
  });

  it("keeps the active subscription visible when server-side disable fails", async () => {
    getSubscriptionMock.mockResolvedValue(subscription);
    invokeMock
      .mockResolvedValueOnce({ data: { ok: true }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "delete failed" } });
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.status).toBe("enabled"));

    await act(async () => { await result.current.disable(); });

    expect(unsubscribeMock).not.toHaveBeenCalled();
    expect(result.current.status).toBe("enabled");
    expect(result.current.error).toBe("disable");
  });

  it("clears a prior action error when capabilities become unavailable", async () => {
    invokeMock
      .mockResolvedValueOnce({ data: { publicKey: "AQAB" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "save failed" } });
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.status).toBe("disabled"));
    await act(async () => { await result.current.enable(); });
    expect(result.current.error).toBe("enable");

    setPermission("denied");
    await act(async () => { await result.current.enable(); });

    expect(result.current.status).toBe("denied");
    expect(result.current.error).toBeNull();
  });
});
