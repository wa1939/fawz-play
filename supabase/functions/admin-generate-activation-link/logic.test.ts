import { describe, expect, it } from 'vitest'
import { buildScannerSafeActivationLink } from './logic.ts'

describe('buildScannerSafeActivationLink', () => {
  it.each(['recovery', 'invite'] as const)(
    'builds a scanner-safe %s link on the approved app origin',
    (type) => {
      const link = buildScannerSafeActivationLink(
        'https://preview.example.com/reset-password',
        type,
        'hashed-secret',
      )

      expect(link).toBe(
        `https://preview.example.com/auth/continue?type=${type}&token_hash=hashed-secret`,
      )
    },
  )

  it('encodes the token hash and does not preserve the provider redirect path', () => {
    const link = buildScannerSafeActivationLink(
      'https://app.example.com/reset-password?ignored=yes',
      'recovery',
      'token+/= value',
    )

    expect(link).toBe(
      'https://app.example.com/auth/continue?type=recovery&token_hash=token%2B%2F%3D+value',
    )
    expect(link).not.toContain('reset-password')
  })
})
