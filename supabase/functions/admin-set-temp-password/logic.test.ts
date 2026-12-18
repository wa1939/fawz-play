import { describe, expect, it, vi } from 'vitest'
import { setTemporaryPassword, type TemporaryPasswordPort } from './logic.ts'

function port(overrides: Partial<TemporaryPasswordPort> = {}): TemporaryPasswordPort {
  return {
    findProfile: vi.fn().mockResolvedValue({ id: 'profile-1' }),
    acquirePasswordChange: vi.fn().mockResolvedValue({
      ok: true,
      cycleId: 'cycle-1',
      state: 'updating',
      attemptId: 'attempt-1',
      mayAttempt: true,
    }),
    derivePassword: vi.fn().mockResolvedValue('Fawz-ABCD-EFGH-1234'),
    updatePassword: vi.fn().mockResolvedValue({ ok: true }),
    activatePasswordChange: vi.fn().mockResolvedValue({ ok: true, affected: 1 }),
    confirmPasswordReady: vi.fn().mockResolvedValue(true),
    ...overrides,
  }
}

describe('setTemporaryPassword', () => {
  it('acquires, updates Auth, activates, rechecks, then discloses the password', async () => {
    const api = port()
    const result = await setTemporaryPassword(
      api,
      'staff@example.test',
      'requested-cycle',
      'requested-attempt',
    )

    expect(api.acquirePasswordChange).toHaveBeenCalledWith(
      'profile-1',
      'requested-cycle',
      'requested-attempt',
    )
    expect(api.updatePassword).toHaveBeenCalledWith(
      'profile-1',
      'Fawz-ABCD-EFGH-1234',
    )
    expect(api.confirmPasswordReady).toHaveBeenCalledWith('profile-1', 'cycle-1')
    expect(result).toEqual({
      outcome: 'updated',
      tempPassword: 'Fawz-ABCD-EFGH-1234',
    })
  })

  it('replays a ready cycle without rotating or rewriting Auth', async () => {
    const api = port({
      acquirePasswordChange: vi.fn().mockResolvedValue({
        ok: true,
        cycleId: 'existing-cycle',
      state: 'ready',
      mayAttempt: false,
      }),
    })

    await expect(
      setTemporaryPassword(api, 'staff@example.test', 'new-cycle', 'new-attempt'),
    ).resolves.toEqual({
      outcome: 'updated',
      tempPassword: 'Fawz-ABCD-EFGH-1234',
    })
    expect(api.derivePassword).toHaveBeenCalledWith('profile-1', 'existing-cycle')
    expect(api.updatePassword).not.toHaveBeenCalled()
    expect(api.activatePasswordChange).not.toHaveBeenCalled()
  })

  it('does not disclose a password when the cycle cannot be acquired', async () => {
    const api = port({
      acquirePasswordChange: vi.fn().mockResolvedValue({ ok: false }),
    })
    await expect(
      setTemporaryPassword(api, 'staff@example.test', 'cycle-1', 'attempt-1'),
    ).resolves.toEqual({ outcome: 'prepare_failed' })
    expect(api.updatePassword).not.toHaveBeenCalled()
  })

  it('leaves an ambiguous Auth write resumable and withholds the password', async () => {
    const api = port({ updatePassword: vi.fn().mockResolvedValue({ ok: false }) })
    await expect(
      setTemporaryPassword(api, 'staff@example.test', 'cycle-1', 'attempt-1'),
    ).resolves.toEqual({ outcome: 'auth_failed' })
    expect(api.activatePasswordChange).not.toHaveBeenCalled()
  })

  it('treats exact same-password as a committed retry and activates it', async () => {
    const api = port({
      updatePassword: vi.fn().mockResolvedValue({
        ok: false,
        samePassword: true,
      }),
    })
    await expect(
      setTemporaryPassword(api, 'staff@example.test', 'cycle-1', 'attempt-1'),
    ).resolves.toEqual({
      outcome: 'updated',
      tempPassword: 'Fawz-ABCD-EFGH-1234',
    })
    expect(api.activatePasswordChange).toHaveBeenCalledOnce()
  })

  it('withholds the credential if the ready state is not durable at response time', async () => {
    const api = port({ confirmPasswordReady: vi.fn().mockResolvedValue(false) })
    await expect(
      setTemporaryPassword(api, 'staff@example.test', 'cycle-1', 'attempt-1'),
    ).resolves.toEqual({ outcome: 'activation_failed' })
  })
})
