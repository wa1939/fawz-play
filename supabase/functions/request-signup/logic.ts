export type SignupRoster = { email: string; fullNameAr: string | null; fullNameEn: string | null; gender: 'male' | 'female' | null }
export type SignupProfile = { id: string; email: string; activatedAt: string | null }
export type ProviderResult = { ok: true } | { ok: false; reason?: 'already_exists' | 'provider_failure' }

export type SignupPort = {
  findRoster(email: string): Promise<SignupRoster | null>
  findProfile(email: string): Promise<SignupProfile | null>
  invite(email: string, metadata: Omit<SignupRoster, 'email'>, redirectTo?: string): Promise<ProviderResult>
  reset(email: string, redirectTo?: string): Promise<ProviderResult>
}

export type SignupResult = { outcome: 'invited' | 'reset' | 'recovered' | 'ineligible' | 'lookup_failed' | 'invite_failed' | 'recovery_failed' }

export async function requestSignup(port: SignupPort, inputEmail: string, redirectTo?: string): Promise<SignupResult> {
  const email = inputEmail.trim().toLowerCase()
  let roster: SignupRoster | null
  try {
    roster = await port.findRoster(email)
  } catch {
    return { outcome: 'lookup_failed' }
  }
  if (!roster) return { outcome: 'ineligible' }
  if (roster.gender !== null && roster.gender !== 'male' && roster.gender !== 'female') return { outcome: 'ineligible' }

  let profile: SignupProfile | null
  try {
    profile = await port.findProfile(email)
  } catch {
    return { outcome: 'lookup_failed' }
  }
  if (profile) {
    try {
      return (await port.reset(email, redirectTo)).ok ? { outcome: 'reset' } : { outcome: 'recovery_failed' }
    } catch {
      return { outcome: 'recovery_failed' }
    }
  }

  let invite: ProviderResult
  try {
    invite = await port.invite(email, { fullNameAr: roster.fullNameAr, fullNameEn: roster.fullNameEn, gender: roster.gender }, redirectTo)
  } catch {
    return { outcome: 'invite_failed' }
  }
  if (invite.ok) return { outcome: 'invited' }
  if (invite.reason !== 'already_exists') return { outcome: 'invite_failed' }
  try {
    return (await port.reset(email, redirectTo)).ok ? { outcome: 'recovered' } : { outcome: 'recovery_failed' }
  } catch {
    return { outcome: 'recovery_failed' }
  }
}
