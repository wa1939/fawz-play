import { createClient } from "https://esm.sh/@supabase/supabase-js@2.101.1";

export async function authenticatedUserId(request: Request): Promise<string | null> {
  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.getUser(authorization.slice(7));
  return error ? null : data.user?.id ?? null;
}
