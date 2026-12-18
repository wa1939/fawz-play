export type TemporaryPasswordPort = {
  findProfile(email: string): Promise<{ id: string } | null>
  acquirePasswordChange(
    profileId: string,
    requestedCycleId: string,
    requestedAttemptId: string,
  ): Promise<{
    ok: boolean
    cycleId?: string
    state?: 'updating' | 'ready'
    attemptId?: string
    mayAttempt?: boolean
  }>
  derivePassword(profileId: string, cycleId: string): Promise<string>
  updatePassword(
    profileId: string,
    password: string,
  ): Promise<{ ok: boolean; samePassword?: boolean }>
  activatePasswordChange(
    profileId: string,
    cycleId: string,
    attemptId: string,
  ): Promise<{ ok: boolean; affected: number }>
  confirmPasswordReady(profileId: string, cycleId: string): Promise<boolean>
}

export type TemporaryPasswordResult =
  | { outcome: 'updated'; tempPassword: string }
  | {
    outcome:
      | 'not_found'
      | 'lookup_failed'
      | 'prepare_failed'
      | 'auth_failed'
      | 'activation_failed'
  }

export async function setTemporaryPassword(
  port: TemporaryPasswordPort,
  inputEmail: string,
  requestedCycleId: string,
  requestedAttemptId: string,
): Promise<TemporaryPasswordResult> {
  const email = inputEmail.trim().toLowerCase()
  let profile: { id: string } | null
  try {
    profile = await port.findProfile(email)
  } catch {
    return { outcome: 'lookup_failed' }
  }
  if (!profile) return { outcome: 'not_found' }

  let acquired: Awaited<ReturnType<TemporaryPasswordPort['acquirePasswordChange']>>
  try {
    acquired = await port.acquirePasswordChange(
      profile.id,
      requestedCycleId,
      requestedAttemptId,
    )
  } catch {
    return { outcome: 'prepare_failed' }
  }
  if (
    !acquired.ok ||
    !acquired.cycleId ||
    (acquired.state !== 'updating' && acquired.state !== 'ready')
  ) {
    return { outcome: 'prepare_failed' }
  }

  const tempPassword = await port.derivePassword(profile.id, acquired.cycleId)
  if (acquired.state === 'updating') {
    if (!acquired.mayAttempt || !acquired.attemptId) {
      return { outcome: 'prepare_failed' }
    }
    let authResult: { ok: boolean; samePassword?: boolean }
    try {
      authResult = await port.updatePassword(profile.id, tempPassword)
    } catch {
      return { outcome: 'auth_failed' }
    }
    if (!authResult.ok && !authResult.samePassword) {
      return { outcome: 'auth_failed' }
    }

    try {
      const activated = await port.activatePasswordChange(
        profile.id,
        acquired.cycleId,
        acquired.attemptId,
      )
      if (!activated.ok || activated.affected !== 1) {
        return { outcome: 'activation_failed' }
      }
    } catch {
      return { outcome: 'activation_failed' }
    }
  }

  try {
    if (!await port.confirmPasswordReady(profile.id, acquired.cycleId)) {
      return { outcome: 'activation_failed' }
    }
  } catch {
    return { outcome: 'activation_failed' }
  }

  return { outcome: 'updated', tempPassword }
}
