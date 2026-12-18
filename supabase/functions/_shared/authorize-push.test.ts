import { describe, expect, it, vi } from "vitest";
import { authorizePushRequest } from "./authorize-push";

const athleteId = "11111111-1111-4111-8111-111111111111";
const adminId = "22222222-2222-4222-8222-222222222222";
const notificationId = "33333333-3333-4333-8333-333333333333";

const deps = {
  verifyBearer: vi.fn(async (token: string) => token === "admin" ? adminId : token === "athlete" ? athleteId : null),
  isAdmin: vi.fn(async (userId: string) => userId === adminId),
};

describe("authorizePushRequest", () => {
  it("returns 401 when identity is absent", async () => {
    expect(await authorizePushRequest({ body: { test_self: true } }, deps)).toMatchObject({ ok: false, status: 401 });
  });

  it("allows an athlete to test only their own subscription", async () => {
    expect(await authorizePushRequest({ authorization: "Bearer athlete", body: { test_self: true } }, deps)).toEqual({
      ok: true, mode: "test_self", userId: athleteId,
    });
  });

  it("denies an athlete privileged notification delivery", async () => {
    expect(await authorizePushRequest({ authorization: "Bearer athlete", body: { notification_id: notificationId } }, deps)).toMatchObject({ ok: false, status: 403 });
  });

  it("allows a verified admin to send a stored notification", async () => {
    expect(await authorizePushRequest({ authorization: "Bearer admin", body: { notification_id: notificationId } }, deps)).toEqual({
      ok: true, mode: "notification", notificationId, principal: "admin", userId: adminId,
    });
  });

  it("allows an authenticated internal trigger to send a stored notification", async () => {
    expect(await authorizePushRequest({
      internalAuthorization: "release-secret",
      internalSecret: "release-secret",
      body: { notification_id: notificationId },
    }, deps)).toEqual({ ok: true, mode: "notification", notificationId, principal: "internal" });
  });

  it.each([
    { payload: { title: "no" } },
    { user_ids: [athleteId], test_self: true },
    { broadcast: true, notification_id: notificationId },
    { test_self: true, notification_id: notificationId },
  ])("rejects malformed or caller-targeted bodies", async (body) => {
    expect(await authorizePushRequest({ authorization: "Bearer admin", body }, deps)).toMatchObject({ ok: false, status: 400 });
  });
});
