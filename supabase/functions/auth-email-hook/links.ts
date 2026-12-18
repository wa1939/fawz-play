export const AUTH_EMAIL_FLOWS = ['signup', 'invite', 'recovery', 'magiclink'] as const
export type AuthEmailFlow = typeof AUTH_EMAIL_FLOWS[number]

const AUTH_EMAIL_FLOW_SET = new Set<string>(AUTH_EMAIL_FLOWS)

export const parseAuthEmailFlow = (value: unknown): AuthEmailFlow | null =>
  typeof value === 'string' && AUTH_EMAIL_FLOW_SET.has(value)
    ? value as AuthEmailFlow
    : null

const requireFlow = (value: unknown): AuthEmailFlow => {
  const flow = parseAuthEmailFlow(value)
  if (!flow) throw new Error('Unsupported auth email flow')
  return flow
}

const appUrl = (appOrigin: string, pathname: string) => {
  const origin = new URL(appOrigin)
  if (origin.protocol !== 'https:' && origin.protocol !== 'http:') {
    throw new Error('Unsupported app origin')
  }
  return new URL(pathname, origin.origin)
}

const legacyCredential = (data: Record<string, unknown>) => {
  const direct = data.token_hash ?? data.tokenHash
  if (typeof direct === 'string' && direct) return direct

  const sourceValue = data.url
    ?? data.action_link
    ?? data.confirmation_url
    ?? data.confirmationUrl
  if (typeof sourceValue !== 'string') return null

  try {
    const source = new URL(sourceValue)
    return source.searchParams.get('token_hash') ?? source.searchParams.get('token')
  } catch {
    return null
  }
}

export const buildCodeEntryUrl = (appOrigin: string, rawFlow: unknown) => {
  const flow = requireFlow(rawFlow)
  const url = appUrl(appOrigin, '/verify-email')
  url.searchParams.set('type', flow)
  return url.toString()
}

export const buildLegacyConfirmationUrl = (
  data: Record<string, unknown>,
  appOrigin: string,
) => {
  const flow = requireFlow(data.action_type ?? data.email_action_type)
  const credential = legacyCredential(data)
  if (!credential) throw new Error('Missing legacy confirmation credential')

  const url = appUrl(appOrigin, '/auth/continue')
  url.searchParams.set('type', flow)
  url.searchParams.set('token_hash', credential)
  return url.toString()
}
