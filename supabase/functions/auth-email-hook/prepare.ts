import {
  buildCodeEntryUrl,
  buildLegacyConfirmationUrl,
  parseAuthEmailFlow,
  type AuthEmailFlow,
} from './links.ts'

export interface AuthFlowTemplateProps {
  siteName: string
  siteUrl: string
  token: string
  codeEntryUrl: string
  confirmationUrl: string
}

export interface PreparedAuthFlowEmail {
  flow: AuthEmailFlow
  templateProps: AuthFlowTemplateProps
}

export const prepareAuthFlowEmail = (
  data: Record<string, unknown>,
  appOrigin: string,
  siteName: string,
): PreparedAuthFlowEmail => {
  const flow = parseAuthEmailFlow(data.action_type ?? data.email_action_type)
  if (!flow) {
    console.error('prepareAuthFlowEmail: unsupported flow', {
      action_type: data.action_type,
      email_action_type: data.email_action_type,
      keys: Object.keys(data),
    })
    throw new Error('Unsupported auth email flow')
  }

  // Accept 6-digit OTP if present; otherwise degrade gracefully so
  // magic-link-only payloads (older GoTrue behavior) still send.
  const rawToken = (data.token ?? data.otp ?? '') as unknown
  const token = typeof rawToken === 'string' && /^\d{6}$/.test(rawToken) ? rawToken : ''

  const siteUrl = new URL(appOrigin).origin
  return {
    flow,
    templateProps: {
      siteName,
      siteUrl,
      token,
      codeEntryUrl: buildCodeEntryUrl(siteUrl, flow),
      confirmationUrl: buildLegacyConfirmationUrl(data, siteUrl),
    },
  }
}
