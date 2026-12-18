import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { requestSignup, type SignupPort } from './logic.ts'

const email = 'staff@example.test'
const roster = { email, fullNameAr: 'اسم تجريبي', fullNameEn: 'Example Staff', gender: 'male' as const }

function port(overrides: Partial<SignupPort> = {}): SignupPort {
  return {
    findRoster: vi.fn().mockResolvedValue(roster),
    findProfile: vi.fn().mockResolvedValue(null),
    invite: vi.fn().mockResolvedValue({ ok: true }),
    reset: vi.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  }
}

describe('requestSignup', () => {
  it('uses the hardened normalized-email RPCs at both lookup boundaries', () => {
    const adapterSource = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')

    expect(adapterSource).toContain("client.rpc('request_signup_lookup_roster', { p_email: normalizedEmail })")
    expect(adapterSource).toContain("client.rpc('request_signup_lookup_profile', { p_email: normalizedEmail })")
    expect(adapterSource).not.toContain("client.from('invited_guests')")
    expect(adapterSource).not.toContain("client.from('profiles')")
    expect(adapterSource).not.toMatch(/\.(?:eq|ilike)\('email',\s*normalizedEmail\)/)
  })

  it('invites exactly once only for a valid roster entry without a profile', async () => {
    const api = port()
    await expect(requestSignup(api, email, 'https://app.example.com/set-password')).resolves.toMatchObject({ outcome: 'invited' })
    expect(api.invite).toHaveBeenCalledOnce()
    expect(api.invite).toHaveBeenCalledWith(email, expect.objectContaining({ gender: 'male' }), 'https://app.example.com/set-password')
    expect(api.reset).not.toHaveBeenCalled()
  })

  it('uses the one normalized input address for lookup and provider work', async () => {
    const api = port({ findRoster: vi.fn().mockResolvedValue({ ...roster, email: 'Stored@Example.test' }) })
    await requestSignup(api, '  STAFF@EXAMPLE.TEST  ', undefined)
    expect(api.findRoster).toHaveBeenCalledWith(email)
    expect(api.invite).toHaveBeenCalledWith(email, expect.anything(), undefined)
  })

  it('resets exactly once for a rostered account with an inactive profile', async () => {
    const api = port({ findProfile: vi.fn().mockResolvedValue({ id: 'profile-1', email, activatedAt: null }) })
    await expect(requestSignup(api, email, undefined)).resolves.toMatchObject({ outcome: 'reset' })
    expect(api.reset).toHaveBeenCalledOnce()
    expect(api.invite).not.toHaveBeenCalled()
  })

  it('does no auth work for an unrostered or invalid-gender address', async () => {
    const api = port({ findRoster: vi.fn().mockResolvedValue({ ...roster, gender: 'other' as never }) })
    await expect(requestSignup(api, email, undefined)).resolves.toMatchObject({ outcome: 'ineligible' })
    expect(api.invite).not.toHaveBeenCalled()
    expect(api.reset).not.toHaveBeenCalled()
  })

  it('invites a domain-allowed roster even when name and gender are not yet known', async () => {
    const api = port({ findRoster: vi.fn().mockResolvedValue({ email, fullNameAr: null, fullNameEn: null, gender: null }) })
    await expect(requestSignup(api, email, undefined)).resolves.toMatchObject({ outcome: 'invited' })
    expect(api.invite).toHaveBeenCalledOnce()
    expect(api.invite).toHaveBeenCalledWith(email, { fullNameAr: null, fullNameEn: null, gender: null }, undefined)
    expect(api.reset).not.toHaveBeenCalled()
  })

  it('recovers once only from a recognizable already-exists invite result', async () => {
    const api = port({ invite: vi.fn().mockResolvedValue({ ok: false, reason: 'already_exists' }) })
    await expect(requestSignup(api, email, undefined)).resolves.toMatchObject({ outcome: 'recovered' })
    expect(api.reset).toHaveBeenCalledOnce()
  })

  it('does not turn an unrecognized invite provider failure into internal success', async () => {
    const api = port({ invite: vi.fn().mockResolvedValue({ ok: false, reason: 'provider_failure' }) })
    await expect(requestSignup(api, email, undefined)).resolves.toMatchObject({ outcome: 'invite_failed' })
    expect(api.reset).not.toHaveBeenCalled()
  })
})
