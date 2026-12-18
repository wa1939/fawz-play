export type PasswordResetProfile = { id: string; email: string; activatedAt: string | null }
export type PasswordResetPort = {
  findProfile(email: string): Promise<PasswordResetProfile | null>
  reset(email: string, redirectTo?: string): Promise<{ ok: boolean }>
}
export type PasswordResetResult = { outcome: 'reset' | 'missing' | 'lookup_failed' | 'reset_failed' }

export async function requestPasswordReset(port: PasswordResetPort, inputEmail: string, redirectTo?: string): Promise<PasswordResetResult> {
  const email = inputEmail.trim().toLowerCase()
  let profile: PasswordResetProfile | null
  try {
    profile = await port.findProfile(email)
  } catch {
    return { outcome: 'lookup_failed' }
  }
  if (!profile) return { outcome: 'missing' }
  try {
    return (await port.reset(profile.email, redirectTo)).ok ? { outcome: 'reset' } : { outcome: 'reset_failed' }
  } catch {
    return { outcome: 'reset_failed' }
  }
}
