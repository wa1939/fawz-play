// Pure helpers for the auth email hook (no Deno/npm imports) so they are unit-testable.
import { buildLegacyConfirmationUrl, parseAuthEmailFlow } from './links.ts'

export interface AuthEmailData {
  token?: string
  token_hash?: string
  token_new?: string
  token_hash_new?: string
  redirect_to?: string
  email_action_type: string
  site_url?: string
}

export const SUBJECTS: Record<string, string> = {
  signup: 'Confirm your email',
  invite: "You've been invited",
  magiclink: 'Your sign-in link',
  recovery: 'Reset your password',
  email_change: 'Confirm your new email',
  reauthentication: 'Your verification code',
  password_changed_notification: 'Your password was changed',
  email_changed_notification: 'Your email was changed',
}

export function isValidOrigin(value: string | undefined | null): value is string {
  if (!value) return false
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value.replace(/\/$/, '')
  } catch {
    return false
  }
}

/** SITE_URL wins; otherwise the first usable origin carried by the payload. */
export function appOriginFor(data: AuthEmailData, siteUrl?: string): string {
  if (siteUrl && isValidOrigin(siteUrl)) return siteUrl
  for (const candidate of [data.redirect_to, data.site_url]) {
    try {
      const url = new URL(candidate ?? '')
      if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin
    } catch { /* try next */ }
  }
  throw new Error('SITE_URL is not configured and the payload carried no usable origin')
}

/** Scanner-safe app links for the flows the frontend handles; Supabase verify URL otherwise. */
export function confirmationUrlFor(data: AuthEmailData, appOrigin: string, supabaseUrl: string, homeUrl: string): string | null {
  const type = data.email_action_type
  const flow = parseAuthEmailFlow(type)
  const credential = data.token_hash ?? data.token
  if (flow) {
    return credential ? buildLegacyConfirmationUrl({ action_type: flow, token_hash: credential }, appOrigin) : null
  }
  if (type === 'reauthentication' || type.endsWith('_notification')) return null
  const url = new URL('/auth/v1/verify', supabaseUrl)
  url.searchParams.set('token', data.token_hash ?? data.token ?? '')
  url.searchParams.set('type', type)
  url.searchParams.set('redirect_to', data.redirect_to ?? homeUrl)
  return url.toString()
}

/** Secure email change sends two messages: one per address, each with its own OTP pair. */
export function planSends(hook: { user: { email?: string; new_email?: string }; data: AuthEmailData }): Array<{ to: string; data: AuthEmailData; variant: 'current' | 'new' }> {
  const data = hook.data
  const type = data.email_action_type
  if (type === 'email_change' && data.token_hash_new && data.token_new && hook.user.new_email) {
    return [
      { to: hook.user.email ?? '', data: { ...data, token: data.token, token_hash: data.token_hash_new }, variant: 'current' },
      { to: hook.user.new_email, data: { ...data, token: data.token_new, token_hash: data.token_hash }, variant: 'new' },
    ]
  }
  return [{ to: hook.user.email ?? '', data, variant: 'current' }]
}
