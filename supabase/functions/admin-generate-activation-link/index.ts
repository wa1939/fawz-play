// Generate a scanner-safe activation link for an admin to share without email.
import { corsHeaders, json, makeAdminClient, requireAdmin, sanitizeRedirectTo, defaultRedirectTo } from '../_shared/admin-auth.ts'
import { buildScannerSafeActivationLink, type ActivationLinkType } from './logic.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const admin = await requireAdmin(req)
  if (!admin) return json({ error: 'Forbidden' }, 403)

  const body = await req.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email) return json({ error: 'Email required' }, 400)

  const requestedRedirectTo = sanitizeRedirectTo(
    body.redirectTo,
    defaultRedirectTo('/reset-password'),
  )
  const appOrigin = new URL(requestedRedirectTo).origin
  const recoveryRedirectTo = `${appOrigin}/reset-password`
  const inviteRedirectTo = `${appOrigin}/set-password`

  const client = makeAdminClient()

  // Existing users recover their account; roster entries without an Auth user
  // receive an invite. Neither provider URL is returned to the browser.
  let linkType: ActivationLinkType = 'recovery'
  let genRes = await (client.auth.admin as any).generateLink({
    type: 'recovery',
    email,
    options: { redirectTo: recoveryRedirectTo },
  })
  if (genRes.error) {
    linkType = 'invite'
    genRes = await (client.auth.admin as any).generateLink({
      type: 'invite',
      email,
      options: { redirectTo: inviteRedirectTo },
    })
  }
  if (genRes.error) return json({ error: genRes.error.message || 'Could not generate link' }, 400)

  const tokenHash = genRes.data?.properties?.hashed_token
  if (typeof tokenHash !== 'string' || !tokenHash) {
    return json({ error: 'Could not generate scanner-safe link' }, 500)
  }
  const actionLink = buildScannerSafeActivationLink(requestedRedirectTo, linkType, tokenHash)

  return json({ success: true, actionLink, linkType, expiresIn: '1 hour' })
})
