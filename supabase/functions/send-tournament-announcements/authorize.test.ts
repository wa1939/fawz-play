import { describe, expect, it } from 'vitest'
import { gateRequest, isServiceRoleBearer } from './authorize.ts'

// Synthetic stand-ins assembled at runtime; no real credential appears in this file.
const CONFIGURED = ['svc', 'role', 'synthetic', '0001'].join('_') + 'x'.repeat(32)
const bearer = (token: string) => `Bearer ${token}`
const post = (authorization: string | null | undefined) => ({ method: 'POST', authorization })

describe('send-tournament-announcements: service-role gate', () => {
  it('allows the operator/cron path: the exact configured service-role bearer on POST', () => {
    expect(gateRequest(post(bearer(CONFIGURED)), CONFIGURED)).toBe('allowed')
    expect(isServiceRoleBearer(bearer(CONFIGURED), CONFIGURED)).toBe(true)
  })

  it('treats the auth scheme case-insensitively and nothing else about the header loosely', () => {
    expect(gateRequest(post(`bearer ${CONFIGURED}`), CONFIGURED)).toBe('allowed')
    expect(gateRequest(post(`  Bearer ${CONFIGURED}  `), CONFIGURED)).toBe('allowed')
  })

  it('denies a missing credential', () => {
    for (const missing of [null, undefined, '']) {
      expect(gateRequest(post(missing), CONFIGURED)).toBe('unauthorized')
    }
  })

  it('denies malformed headers', () => {
    const malformed = [
      CONFIGURED,
      `Basic ${CONFIGURED}`,
      `Token ${CONFIGURED}`,
      'Bearer',
      'Bearer ',
      `Bearer  ${CONFIGURED}`,
      `${bearer(CONFIGURED)} extra`,
      `${bearer(CONFIGURED)};role=service_role`,
    ]
    for (const header of malformed) {
      expect(gateRequest(post(header), CONFIGURED), header.split(CONFIGURED).join('<key>')).toBe('unauthorized')
    }
  })

  it('denies every other token, including user-looking JWTs, and ignores role hints', () => {
    const userJwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJyb2xlIjoiYXV0aGVudGljYXRlZCJ9', 'c2lnbmF0dXJl'].join('.')
    for (const other of [userJwt, 'anon-publishable-key', CONFIGURED.slice(0, -1), `${CONFIGURED}0`, CONFIGURED.toUpperCase()]) {
      expect(isServiceRoleBearer(bearer(other), CONFIGURED), other.slice(0, 12)).toBe(false)
    }
    // Hints elsewhere in the request never substitute for the bearer.
    const hinted = { ...post(bearer(userJwt)), role: 'service_role', search: '?role=service_role', 'x-role': 'service_role' }
    expect(gateRequest(hinted, CONFIGURED)).toBe('unauthorized')
    const anonymous = { ...post(null), role: 'service_role' }
    expect(gateRequest(anonymous, CONFIGURED)).toBe('unauthorized')
  })

  it('fails closed when the server key is unconfigured, whatever is presented', () => {
    for (const unconfigured of [undefined, null, '', '   ']) {
      expect(gateRequest(post(bearer('')), unconfigured)).toBe('unauthorized')
      expect(gateRequest(post(bearer(String(unconfigured ?? ''))), unconfigured)).toBe('unauthorized')
      expect(gateRequest(post(bearer(CONFIGURED)), unconfigured)).toBe('unauthorized')
    }
  })

  it('keeps OPTIONS preflight and rejects every non-POST method, even with the right credential', () => {
    expect(gateRequest({ method: 'OPTIONS', authorization: undefined }, undefined)).toBe('preflight')
    expect(gateRequest({ method: 'options', authorization: undefined }, CONFIGURED)).toBe('preflight')
    for (const method of ['GET', 'put', 'DELETE', 'PATCH', 'HEAD', '']) {
      expect(gateRequest({ method, authorization: bearer(CONFIGURED) }, CONFIGURED), method).toBe('method_not_allowed')
    }
    expect(gateRequest({ method: 'GET', authorization: null }, undefined)).toBe('method_not_allowed')
  })
})
