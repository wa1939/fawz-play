import { corsHeaders, json, makeAdminClient, sanitizeRedirectTo, sha256Hex, defaultRedirectTo } from '../_shared/admin-auth.ts'
import { verifyLoginOtp, type LoginOtpPort, type OtpReservationOutcome } from './logic.ts'

const INVALID_OTP = { error: 'Invalid or expired code' }
const OTP_UNAVAILABLE = { error: 'Verification temporarily unavailable' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const body = await req.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!email || !/^\d{6}$/.test(code)) return json(INVALID_OTP, 400)

  const client = makeAdminClient()
  const port: LoginOtpPort = {
    hash: sha256Hex,
    reservationId: () => crypto.randomUUID(),
    async reserve(targetEmail, codeHash, reservationId) {
      const { data, error } = await client.rpc('reserve_login_otp', { p_email: targetEmail, p_code_hash: codeHash, p_reservation_id: reservationId }).maybeSingle()
      if (error || !data) throw new Error('otp reservation failed')
      return { outcome: data.outcome as OtpReservationOutcome, otpId: data.otp_id }
    },
    async generateLink(targetEmail, redirectTo) {
      const { data, error } = await (client.auth.admin as any).generateLink({ type: 'recovery', email: targetEmail, options: { redirectTo } })
      const actionLink = data?.properties?.action_link ?? data?.action_link
      return error || typeof actionLink !== 'string' ? { ok: false } : { ok: true, actionLink }
    },
    async finalize(otpId, reservationId, consume) {
      const { data, error } = await client.rpc('finalize_login_otp_reservation', { p_otp_id: otpId, p_reservation_id: reservationId, p_consume: consume })
      if (error) throw new Error('otp finalization failed')
      return data === true
    },
  }
  const result = await verifyLoginOtp(port, email, code, sanitizeRedirectTo(body.redirectTo, defaultRedirectTo('/reset-password')))
  if (result.outcome === 'verified') return json({ success: true, actionLink: result.actionLink })
  return result.outcome === 'invalid' ? json(INVALID_OTP, 400) : json(OTP_UNAVAILABLE, 503)
})
