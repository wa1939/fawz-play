import { corsHeaders } from "./cors.ts";

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
export const preflightResponse = () => new Response("ok", { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
