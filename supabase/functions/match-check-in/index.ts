import { createClient } from "https://esm.sh/@supabase/supabase-js@2.101.1";
import { authenticatedUserId } from "../_shared/auth.ts";
import { verifyQrToken } from "../_shared/qr-token.ts";
import { jsonResponse, preflightResponse } from "../_shared/http.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statusFor = (message: string) => message.includes("OUTSIDE_WINDOW") || message.includes("MATCH_STATE") || message.includes("MISSING_TIME") ? 409 : message.includes("FORBIDDEN") || message.includes("NOT_ELIGIBLE") ? 403 : 400;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return preflightResponse();
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  if (Number(request.headers.get("content-length") ?? 0) > 4096) return jsonResponse({ error: "Invalid request" }, 400);
  const scannerId = await authenticatedUserId(request);
  if (!scannerId) return jsonResponse({ error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => null) as { schema_version?: unknown; match_id?: unknown; token?: unknown } | null;
  if (!body || body.schema_version !== 1 || typeof body.match_id !== "string" || !UUID.test(body.match_id) || typeof body.token !== "string" || body.token.length > 2048) return jsonResponse({ error: "Invalid request" }, 400);
  const secret = Deno.env.get("QR_TOKEN_SIGNING_SECRET") ?? "";
  if (new TextEncoder().encode(secret).length < 32) return jsonResponse({ error: "QR_TOKEN_SIGNING_SECRET is not configured" }, 500);
  let attendeeId: string;
  try { attendeeId = (await verifyQrToken(body.token, secret)).sub; }
  catch { return jsonResponse({ error: "Invalid or expired QR token" }, 401); }

  const authorization = request.headers.get("Authorization")!;
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } }, auth: { persistSession: false },
  });
  const { data, error } = await client.rpc("check_in_match_attendee", { p_match_id: body.match_id, p_attendee_user_id: attendeeId });
  if (error) return jsonResponse({ error: error.message.startsWith("FAWZ_") ? error.message.split(/[\n:]/)[0] : "Check-in failed" }, statusFor(error.message));
  return jsonResponse(data);
});
