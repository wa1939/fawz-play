import { authenticatedUserId } from "../_shared/auth.ts";
import { issueQrToken } from "../_shared/qr-token.ts";
import { jsonResponse, preflightResponse } from "../_shared/http.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return preflightResponse();
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const userId = await authenticatedUserId(request);
  if (!userId) return jsonResponse({ error: "Unauthorized" }, 401);
  const secret = Deno.env.get("QR_TOKEN_SIGNING_SECRET") ?? "";
  if (new TextEncoder().encode(secret).length < 32) return jsonResponse({ error: "QR_TOKEN_SIGNING_SECRET is not configured" }, 500);
  try {
    const { token, claims } = await issueQrToken(userId, secret);
    return jsonResponse({ schema_version: 1, token, expires_at: new Date(claims.exp * 1000).toISOString() });
  } catch {
    return jsonResponse({ error: "Could not issue QR token" }, 500);
  }
});
