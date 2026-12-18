import { createClient } from 'npm:@supabase/supabase-js@2'
import { optionalRedirectTo } from '../_shared/admin-auth.ts'
import { requestSignup, type SignupPort } from './logic.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const GENERIC_OK = { success: true, message: 'If your email is on the invitation list, an activation email has been sent.' }


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { email, redirectTo } = await req.json().catch(() => ({}))
  if (!email || typeof email !== 'string') return json({ error: 'Email required' }, 400)

  try {
    const serviceKey = Deno.env.get('EDGE_SERVICE_ROLE_KEY')
      ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const client = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey)
    const { data: maintenance, error: maintenanceError } = await client.rpc('get_release_maintenance_state').maybeSingle()
    if (maintenanceError) return json(GENERIC_OK)
    if (maintenance?.active) return json({ error: 'FAWZ_RELEASE_MAINTENANCE' }, 503)
    const port: SignupPort = {
      async findRoster(normalizedEmail) {
        const { data, error } = await client.rpc('request_signup_lookup_roster', { p_email: normalizedEmail }).maybeSingle()
        if (error) throw new Error('roster lookup failed')
        if (!data) return null
        return { email: data.email, fullNameAr: data.full_name_ar, fullNameEn: data.full_name_en, gender: data.gender as 'male' | 'female' | null }
      },
      async findProfile(normalizedEmail) {
        const { data, error } = await client.rpc('request_signup_lookup_profile', { p_email: normalizedEmail }).maybeSingle()
        if (error) throw new Error('profile lookup failed')
        return data ? { id: data.id, email: data.email, activatedAt: data.activated_at } : null
      },
      async invite(targetEmail, metadata, safeRedirect) {
        const { error } = await client.auth.admin.inviteUserByEmail(targetEmail, { data: { full_name_ar: metadata.fullNameAr, full_name_en: metadata.fullNameEn, gender: metadata.gender }, redirectTo: safeRedirect })
        if (!error) return { ok: true }
        const recognizableAlreadyExists = error.code === 'user_already_exists' || /already (registered|exists)/i.test(error.message ?? '')
        return { ok: false, reason: recognizableAlreadyExists ? 'already_exists' : 'provider_failure' }
      },
      async reset(targetEmail, safeRedirect) {
        const { error } = await client.auth.resetPasswordForEmail(targetEmail, { redirectTo: safeRedirect })
        return error ? { ok: false, reason: 'provider_failure' } : { ok: true }
      },
    }
    await requestSignup(port, email, optionalRedirectTo(redirectTo))
  } catch { /* public response remains anonymous */ }
  return json(GENERIC_OK)
})
