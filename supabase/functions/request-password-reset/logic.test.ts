import { describe, expect, it, vi } from 'vitest'
import { requestPasswordReset, type PasswordResetPort } from './logic.ts'

const email = 'staff@example.test'

function port(overrides: Partial<PasswordResetPort> = {}): PasswordResetPort {
  return { findProfile: vi.fn().mockResolvedValue({ id: 'profile-1', email, activatedAt: null }), reset: vi.fn().mockResolvedValue({ ok: true }), ...overrides }
}

describe('requestPasswordReset', () => {
  it('resets an inactive profile and never invites', async () => {
    const api = port()
    await expect(requestPasswordReset(api, email, undefined)).resolves.toMatchObject({ outcome: 'reset' })
    expect(api.reset).toHaveBeenCalledOnce()
  })

  it('resets an active profile exactly once', async () => {
    const api = port({ findProfile: vi.fn().mockResolvedValue({ id: 'profile-1', email, activatedAt: '2026-01-01T00:00:00.000Z' }) })
    await requestPasswordReset(api, email, undefined)
    expect(api.reset).toHaveBeenCalledOnce()
  })

  it('has no auth side effect for a missing profile', async () => {
    const api = port({ findProfile: vi.fn().mockResolvedValue(null) })
    await expect(requestPasswordReset(api, email, undefined)).resolves.toMatchObject({ outcome: 'missing' })
    expect(api.reset).not.toHaveBeenCalled()
  })

  it('keeps provider errors as a sanitized internal outcome', async () => {
    const api = port({ reset: vi.fn().mockResolvedValue({ ok: false }) })
    await expect(requestPasswordReset(api, email, undefined)).resolves.toMatchObject({ outcome: 'reset_failed' })
  })
})
