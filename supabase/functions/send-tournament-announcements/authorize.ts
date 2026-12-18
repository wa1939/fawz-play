// Who may run the announcement job: only this server's own service-role bearer.
// The gateway already verifies a JWT; this additionally pins it to the exact
// configured service-role key, so an ordinary signed-in user cannot trigger the run.
// Pure and environment-free so the gate is unit-testable under Vitest.

export type GateDecision = 'preflight' | 'method_not_allowed' | 'unauthorized' | 'allowed'

export interface GateInput {
  method: string
  authorization: string | null | undefined
}

// Exactly one auth scheme, one space, one token: no parameters, no extra tokens.
const BEARER = /^bearer ([^\s]+)$/i

function sameSecret(presented: string, expected: string): boolean {
  // Walks every byte instead of stopping at the first difference, so a mismatch is not exposed by a
  // short-circuit comparison. That narrows one timing signal; it is not a proof against every side channel.
  const encode = new TextEncoder()
  const a = encode.encode(presented)
  const b = encode.encode(expected)
  let diff = a.length ^ b.length
  const n = Math.max(a.length, b.length)
  for (let i = 0; i < n; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

/** True only for `Bearer <configured service-role key>`, exactly. Fails closed on anything else. */
export function isServiceRoleBearer(
  authorization: string | null | undefined,
  configuredServiceRoleKey: string | null | undefined,
): boolean {
  const expected = configuredServiceRoleKey ?? ''
  if (expected.trim() === '') return false // unconfigured: nobody qualifies
  if (typeof authorization !== 'string') return false // missing
  const match = BEARER.exec(authorization.trim())
  if (!match) return false // malformed: no scheme, empty token, or extra tokens/parameters
  return sameSecret(match[1], expected)
}

/** Order is part of the contract: preflight, then method, then credential — before any body read. */
export function gateRequest(input: GateInput, configuredServiceRoleKey: string | null | undefined): GateDecision {
  const method = (input.method ?? '').toUpperCase()
  if (method === 'OPTIONS') return 'preflight'
  if (method !== 'POST') return 'method_not_allowed'
  return isServiceRoleBearer(input.authorization, configuredServiceRoleKey) ? 'allowed' : 'unauthorized'
}
