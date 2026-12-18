import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2'
export { ALLOWED_REDIRECT_ORIGINS, defaultRedirectTo, optionalRedirectTo, sanitizeRedirectTo } from './email/config.ts'
import { optionalRedirectTo } from './email/config.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function makeAdminClient(): SupabaseClient {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('EDGE_SERVICE_ROLE_KEY')
      ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )
}

// Returns { adminUserId } if the caller is a signed-in admin; otherwise null.
export async function requireAdmin(req: Request): Promise<{ adminUserId: string } | null> {
  const authHeader = req.headers.get('Authorization') || ''
  const token = authHeader.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: userData } = await userClient.auth.getUser()
  if (!userData?.user) return null
  const admin = makeAdminClient()
  const { data: roleRow } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id)
    .eq('role', 'admin')
    .maybeSingle()
  if (!roleRow) return null
  return { adminUserId: userData.user.id }
}

export function sanitizeRedirectTo(input: unknown, fallback: string): string {
  return optionalRedirectTo(input) ?? fallback;
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}
