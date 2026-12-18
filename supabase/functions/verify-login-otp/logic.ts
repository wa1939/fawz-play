export type OtpReservationOutcome = 'reserved' | 'invalid' | 'expired' | 'locked' | 'busy' | 'missing'
export type LoginOtpPort = {
  hash(code: string): Promise<string>
  reservationId(): string
  reserve(email: string, codeHash: string, reservationId: string): Promise<{ outcome: OtpReservationOutcome; otpId: string | null }>
  generateLink(email: string, redirectTo?: string): Promise<{ ok: boolean; actionLink?: string }>
  finalize(otpId: string, reservationId: string, consume: boolean): Promise<boolean>
}
export type LoginOtpResult = { outcome: 'invalid' } | { outcome: 'operational_failure' } | { outcome: 'verified'; actionLink: string }

export async function verifyLoginOtp(port: LoginOtpPort, inputEmail: string, code: string, redirectTo?: string): Promise<LoginOtpResult> {
  const email = inputEmail.trim().toLowerCase()
  let codeHash: string
  let reservationId: string
  let reservation: { outcome: OtpReservationOutcome; otpId: string | null }
  try {
    codeHash = await port.hash(code)
    reservationId = port.reservationId()
    reservation = await port.reserve(email, codeHash, reservationId)
  } catch {
    return { outcome: 'operational_failure' }
  }
  if (reservation.outcome !== 'reserved' || !reservation.otpId) return { outcome: 'invalid' }

  let link: { ok: boolean; actionLink?: string }
  try {
    link = await port.generateLink(email, redirectTo)
  } catch {
    await release(port, reservation.otpId, reservationId)
    return { outcome: 'operational_failure' }
  }
  if (!link.ok || !link.actionLink) {
    await release(port, reservation.otpId, reservationId)
    return { outcome: 'operational_failure' }
  }
  try {
    if (await port.finalize(reservation.otpId, reservationId, true)) return { outcome: 'verified', actionLink: link.actionLink }
  } catch { /* release below */ }
  await release(port, reservation.otpId, reservationId)
  return { outcome: 'operational_failure' }
}

async function release(port: LoginOtpPort, otpId: string, reservationId: string): Promise<void> {
  try { await port.finalize(otpId, reservationId, false) } catch { /* compensation is best effort */ }
}
