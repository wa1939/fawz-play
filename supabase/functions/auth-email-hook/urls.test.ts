import { describe, expect, it } from 'vitest'
import { appOriginFor, confirmationUrlFor, isValidOrigin, planSends, SUBJECTS } from './urls.ts'
import { parseAuthEmailFlow, buildLegacyConfirmationUrl } from './links.ts'

const APP = 'https://app.example.com'
const DB = 'https://db.example.com'
const HOME = `${APP}/home`

describe('auth email hook URL planning', () => {
  it('builds scanner-safe app links for the flows the frontend handles', () => {
    expect(confirmationUrlFor({ email_action_type: 'invite', token_hash: 'abc123', token: '305805' }, APP, DB, HOME))
      .toBe(`${APP}/auth/continue?type=invite&token_hash=abc123`)
    expect(confirmationUrlFor({ email_action_type: 'recovery', token_hash: 'h' }, APP, DB, HOME))
      .toBe(`${APP}/auth/continue?type=recovery&token_hash=h`)
    expect(parseAuthEmailFlow('email_change')).toBeNull()
  })

  it('refuses to build a legacy link without a credential', () => {
    expect(confirmationUrlFor({ email_action_type: 'invite' }, APP, DB, HOME)).toBeNull()
    expect(() => buildLegacyConfirmationUrl({ action_type: 'invite' }, APP)).toThrow('credential')
  })

  it('uses the Supabase verify endpoint for email change and no link for OTP-only flows', () => {
    expect(confirmationUrlFor({ email_action_type: 'email_change', token: '305805', redirect_to: `${APP}/home` }, APP, DB, HOME))
      .toBe(`${DB}/auth/v1/verify?token=305805&type=email_change&redirect_to=${encodeURIComponent(`${APP}/home`)}`)
    expect(confirmationUrlFor({ email_action_type: 'email_change', token: '305805' }, APP, DB, HOME))
      .toBe(`${DB}/auth/v1/verify?token=305805&type=email_change&redirect_to=${encodeURIComponent(HOME)}`)
    expect(confirmationUrlFor({ email_action_type: 'reauthentication', token: '123456' }, APP, DB, HOME)).toBeNull()
    expect(confirmationUrlFor({ email_action_type: 'password_changed_notification' }, APP, DB, HOME)).toBeNull()
  })

  it('derives the app origin from SITE_URL first, then from the payload', () => {
    expect(appOriginFor({ email_action_type: 'signup' }, APP)).toBe(APP)
    expect(appOriginFor({ email_action_type: 'signup', redirect_to: 'https://fallback.example.com/set-password' })).toBe('https://fallback.example.com')
    expect(() => appOriginFor({ email_action_type: 'signup' }, 'javascript:alert(1)')).toThrow('SITE_URL')
    expect(appOriginFor({ email_action_type: 'signup', site_url: 'https://site.example.com' }, 'not a url')).toBe('https://site.example.com')
    expect(() => appOriginFor({ email_action_type: 'signup' })).toThrow('SITE_URL')
    expect(isValidOrigin('https://app.example.com/')).toBe(true)   // a trailing slash is normalized, not rejected
    expect(isValidOrigin('https://app.example.com')).toBe(true)
  })

  it('maps every Supabase email action to a subject', () => {
    for (const action of ['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'reauthentication', 'password_changed_notification', 'email_changed_notification']) {
      expect(SUBJECTS[action], action).toBeTruthy()
    }
  })

  it('plans two sends for a secure email change and one otherwise', () => {
    const secure = planSends({
      user: { email: 'old@example.com', new_email: 'new@example.com' },
      data: { email_action_type: 'email_change', token: '111111', token_hash: 'hash-old', token_new: '222222', token_hash_new: 'hash-new' },
    })
    expect(secure.map((send) => send.to)).toEqual(['old@example.com', 'new@example.com'])
    // Field names are reversed on purpose: the current address gets token + token_hash_new.
    expect(secure[0].data).toMatchObject({ token: '111111', token_hash: 'hash-new' })
    expect(secure[1].data).toMatchObject({ token: '222222', token_hash: 'hash-old' })
    expect(planSends({ user: { email: 'one@example.com' }, data: { email_action_type: 'recovery', token_hash: 'x' } })).toHaveLength(1)
  })
})
