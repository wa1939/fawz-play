import { constantTimeTextEqual } from '../_shared/temporary-password.ts'

export type PasswordCompletionAssessment =
  | { outcome: 'ready'; cycleId: string | null }
  | { outcome: 'temporary_password_reused' | 'reissue_required' }

export function authErrorCodeFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const errorPayload = payload as Record<string, unknown>
  if (typeof errorPayload.error_code === 'string') {
    return errorPayload.error_code
  }
  // Tolerate older/custom gateways that exposed a string code.
  return typeof errorPayload.code === 'string' ? errorPayload.code : null
}

export async function assessPasswordCompletion(
  password: string,
  mustChangePassword: boolean,
  cycleId: string | null,
  issuedTemporaryPassword: string | null,
): Promise<PasswordCompletionAssessment> {
  if (mustChangePassword && (!cycleId || !issuedTemporaryPassword)) {
    return { outcome: 'reissue_required' }
  }
  if (
    issuedTemporaryPassword &&
    constantTimeTextEqual(password, issuedTemporaryPassword)
  ) {
    return { outcome: 'temporary_password_reused' }
  }
  return {
    outcome: 'ready',
    cycleId,
  }
}
