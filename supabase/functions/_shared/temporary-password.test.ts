import { describe, expect, it } from 'vitest'
import {
  completionCandidateKey,
  constantTimeTextEqual,
  deriveTemporaryPassword,
} from './temporary-password.ts'

describe('cycle-bound temporary credentials', () => {
  it('re-derives the same strong credential for an issuance retry', async () => {
    const first = await deriveTemporaryPassword('user-1', 'cycle-1', 'server-secret')
    const retry = await deriveTemporaryPassword('user-1', 'cycle-1', 'server-secret')
    const anotherCycle = await deriveTemporaryPassword('user-1', 'cycle-2', 'server-secret')

    expect(first).toMatch(
      /^Fawz-(?:[A-Z2-9]{4}-){6}\d{4}$/,
    )
    expect(retry).toBe(first)
    expect(anotherCycle).not.toBe(first)
    expect(first).not.toContain('server-secret')
  })

  it('binds completion retries to the same candidate without storing plaintext', async () => {
    const first = await completionCandidateKey(
      'user-1',
      'cycle-1',
      'athlete-password',
      'server-secret',
    )
    const retry = await completionCandidateKey(
      'user-1',
      'cycle-1',
      'athlete-password',
      'server-secret',
    )
    const competing = await completionCandidateKey(
      'user-1',
      'cycle-1',
      'different-password',
      'server-secret',
    )

    expect(retry).toBe(first)
    expect(competing).not.toBe(first)
    expect(first).not.toContain('athlete-password')
  })

  it('compares the issued plaintext without timing-dependent early returns', () => {
    expect(constantTimeTextEqual('same', 'same')).toBe(true)
    expect(constantTimeTextEqual('same', 'different')).toBe(false)
  })
})
