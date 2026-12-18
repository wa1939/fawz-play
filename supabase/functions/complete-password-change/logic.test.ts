import { describe, expect, it } from 'vitest'
import {
  assessPasswordCompletion,
  authErrorCodeFromPayload,
} from './logic.ts'

describe('trusted password completion', () => {
  it('rejects reuse of the temporary password', async () => {
    await expect(
      assessPasswordCompletion(
        'Fawz-ABCD-EFGH-1234',
        true,
        'cycle-1',
        'Fawz-ABCD-EFGH-1234',
      ),
    ).resolves.toEqual({ outcome: 'temporary_password_reused' })
  })

  it('accepts a different password and binds finalization to the cycle', async () => {
    await expect(
      assessPasswordCompletion(
        'athlete-selected-password',
        true,
        'cycle-1',
        'Fawz-ABCD-EFGH-1234',
      ),
    ).resolves.toEqual({ outcome: 'ready', cycleId: 'cycle-1' })
  })

  it('fails closed when a forced account has no verifiable issuance', async () => {
    await expect(
      assessPasswordCompletion('athlete-selected-password', true, null, null),
    ).resolves.toEqual({ outcome: 'reissue_required' })
  })

  it('allows ordinary invite and recovery completion without a cycle', async () => {
    await expect(
      assessPasswordCompletion('athlete-selected-password', false, null, null),
    ).resolves.toEqual({ outcome: 'ready', cycleId: null })
  })

  it('reads the current GoTrue error_code even when code is numeric', () => {
    expect(
      authErrorCodeFromPayload({
        code: 422,
        error_code: 'same_password',
        msg: 'New password should be different',
      }),
    ).toBe('same_password')
  })

  it('tolerates a legacy string code and rejects malformed payloads', () => {
    expect(authErrorCodeFromPayload({ code: 'same_password' })).toBe(
      'same_password',
    )
    expect(authErrorCodeFromPayload({ code: 422 })).toBeNull()
    expect(authErrorCodeFromPayload(null)).toBeNull()
  })
})
