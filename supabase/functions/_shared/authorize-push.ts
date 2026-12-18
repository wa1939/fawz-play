export type PushAuthorization =
  | { ok: true; mode: "test_self"; userId: string }
  | { ok: true; mode: "notification"; notificationId: string; principal: "admin"; userId: string }
  | { ok: true; mode: "notification"; notificationId: string; principal: "internal" }
  | { ok: false; status: 400 | 401 | 403; error: string };

export interface PushAuthorizationRequest {
  authorization?: string | null;
  internalAuthorization?: string | null;
  internalSecret?: string | null;
  body: unknown;
}

export interface PushAuthorizationDependencies {
  verifyBearer(token: string): Promise<string | null>;
  isAdmin(userId: string): Promise<boolean>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function constantTimeEqual(left: string, right: string): boolean {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

function parseBody(body: unknown):
  | { ok: true; mode: "test_self" }
  | { ok: true; mode: "notification"; notificationId: string }
  | { ok: false; status: 400; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "Invalid request body" };
  }

  const record = body as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1) {
    return { ok: false, status: 400, error: "Exactly one supported delivery mode is required" };
  }

  if (record.test_self === true) return { ok: true, mode: "test_self" };
  if (typeof record.notification_id === "string" && UUID.test(record.notification_id)) {
    return { ok: true, mode: "notification", notificationId: record.notification_id };
  }

  return { ok: false, status: 400, error: "Unsupported delivery mode" };
}

export async function authorizePushRequest(
  request: PushAuthorizationRequest,
  dependencies: PushAuthorizationDependencies,
): Promise<PushAuthorization> {
  const parsed = parseBody(request.body);
  if (!parsed.ok) return parsed;

  const expectedInternalSecret = request.internalSecret ?? "";
  const suppliedInternalSecret = request.internalAuthorization ?? "";
  if (
    parsed.mode === "notification" &&
    expectedInternalSecret.length > 0 &&
    constantTimeEqual(suppliedInternalSecret, expectedInternalSecret)
  ) {
    return {
      ok: true,
      mode: "notification",
      notificationId: parsed.notificationId,
      principal: "internal",
    };
  }

  const authorization = request.authorization ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const userId = await dependencies.verifyBearer(authorization.slice(7));
  if (!userId) return { ok: false, status: 401, error: "Unauthorized" };

  if (parsed.mode === "test_self") return { ok: true, mode: "test_self", userId };
  if (!(await dependencies.isAdmin(userId))) {
    return { ok: false, status: 403, error: "Administrator access required" };
  }

  return {
    ok: true,
    mode: "notification",
    notificationId: parsed.notificationId,
    principal: "admin",
    userId,
  };
}
