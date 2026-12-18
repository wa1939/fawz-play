import { describe, expect, it, vi } from 'vitest'
import { verifyLoginOtp, type LoginOtpPort } from './logic.ts'

const email = 'staff@example.test'
const code = '123456'

function port(overrides: Partial<LoginOtpPort> = {}): LoginOtpPort {
  return {
    hash: vi.fn().mockResolvedValue('opaque-hash'),
    reservationId: vi.fn().mockReturnValue('11111111-1111-4111-8111-111111111111'),
    reserve: vi.fn().mockResolvedValue({ outcome: 'reserved', otpId: '22222222-2222-4222-8222-222222222222' }),
    generateLink: vi.fn().mockResolvedValue({ ok: true, actionLink: 'https://example.test/opaque-link' }),
    finalize: vi.fn().mockResolvedValue(true),
    ...overrides,
  }
}

describe('verifyLoginOtp', () => {
  it.each(['invalid', 'expired', 'locked', 'busy', 'missing'] as const)('never generates a link for %s reservations', async (outcome) => {
    const api = port({ reserve: vi.fn().mockResolvedValue({ outcome, otpId: null }) })
    await expect(verifyLoginOtp(api, email, code, 'https://app.example.com/set-password')).resolves.toEqual({ outcome: 'invalid' })
    expect(api.generateLink).not.toHaveBeenCalled()
  })

  it('releases a reservation when link generation fails', async () => {
    const api = port({ generateLink: vi.fn().mockResolvedValue({ ok: false }) })
    await expect(verifyLoginOtp(api, email, code, undefined)).resolves.toEqual({ outcome: 'operational_failure' })
    expect(api.finalize).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', false)
  })

  it('returns a link only when the conditional consume succeeds', async () => {
    const api = port()
    await expect(verifyLoginOtp(api, email, code, undefined)).resolves.toEqual({ outcome: 'verified', actionLink: 'https://example.test/opaque-link' })
    expect(api.finalize).toHaveBeenLastCalledWith('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', true)
  })

  it('releases and withholds the link if conditional consume fails', async () => {
    const api = port({ finalize: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true) })
    await expect(verifyLoginOtp(api, email, code, undefined)).resolves.toEqual({ outcome: 'operational_failure' })
    expect(api.finalize).toHaveBeenNthCalledWith(2, '22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', false)
  })

  it('allows one concurrent reservation winner to generate a link', async () => {
    let claimed = false
    const reserve = vi.fn().mockImplementation(async () => {
      if (claimed) return { outcome: 'busy' as const, otpId: null }
      claimed = true
      return { outcome: 'reserved' as const, otpId: '22222222-2222-4222-8222-222222222222' }
    })
    const api = port({ reserve, reservationId: vi.fn().mockReturnValueOnce('11111111-1111-4111-8111-111111111111').mockReturnValueOnce('33333333-3333-4333-8333-333333333333') })
    await Promise.all([verifyLoginOtp(api, email, code, undefined), verifyLoginOtp(api, email, code, undefined)])
    expect(api.generateLink).toHaveBeenCalledTimes(1)
  })
})
