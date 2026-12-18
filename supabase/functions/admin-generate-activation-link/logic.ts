export type ActivationLinkType = 'recovery' | 'invite'

export function buildScannerSafeActivationLink(
  redirectTo: string,
  type: ActivationLinkType,
  tokenHash: string,
): string {
  const link = new URL('/auth/continue', new URL(redirectTo).origin)
  link.searchParams.set('type', type)
  link.searchParams.set('token_hash', tokenHash)
  return link.toString()
}
