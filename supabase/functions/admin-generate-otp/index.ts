// Generate a 6-digit login code for a user. Admin-only.
// Returns the plain code once so the admin can share it via chat.
import { corsHeaders, json, makeAdminClient, requireAdmin, sha256Hex } from '../_shared/admin-auth.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const admin = await requireAdmin(req)
  if (!admin) return json({ error: 'Forbidden' }, 403)

  const body = await req.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email) return json({ error: 'Email required' }, 400)

  const client = makeAdminClient()

  // Verify user exists
  const { data: userRow } = await client
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle()
  if (!userRow) return json({ error: 'User not found' }, 404)

  // Generate a 6-digit code
  const rand = crypto.getRandomValues(new Uint32Array(1))[0]
  const code = String(rand % 1_000_000).padStart(6, '0')
  const codeHash = await sha256Hex(code)
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()

  // Invalidate any previous unused codes for this email
  await client.from('login_otps')
    .update({ used_at: new Date().toISOString() })
    .eq('email', email)
    .is('used_at', null)

  const { error: insErr } = await client.from('login_otps').insert({
    email,
    code_hash: codeHash,
    expires_at: expiresAt,
    issued_by: admin.adminUserId,
  })
  if (insErr) return json({ error: insErr.message }, 500)

  return json({ success: true, code, expiresInMinutes: 15 })
})
