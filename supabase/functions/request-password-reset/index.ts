import { createClient } from 'npm:@supabase/supabase-js@2'
import { optionalRedirectTo } from '../_shared/admin-auth.ts'
import { requestPasswordReset, type PasswordResetPort } from './logic.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const GENERIC_OK = { success: true }
function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }) }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { email, redirectTo } = await req.json().catch(() => ({}))
  if (!email || typeof email !== 'string') return json({ error: 'Email required' }, 400)
  try {
    const serviceKey = Deno.env.get('EDGE_SERVICE_ROLE_KEY')
      ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const client = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey)
    const port: PasswordResetPort = {
      async findProfile(normalizedEmail) {
        const { data, error } = await client.from('profiles').select('id, email, activated_at').ilike('email', normalizedEmail).maybeSingle()
        if (error) throw new Error('profile lookup failed')
        return data ? { id: data.id, email: data.email, activatedAt: data.activated_at } : null
      },
      async reset(targetEmail, safeRedirect) {
        const { error } = await client.auth.resetPasswordForEmail(targetEmail, { redirectTo: safeRedirect })
        return { ok: !error }
      },
    }
    await requestPasswordReset(port, email, optionalRedirectTo(redirectTo))
  } catch { /* public response remains anonymous */ }
  return json(GENERIC_OK)
})
