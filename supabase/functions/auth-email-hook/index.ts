import * as React from 'npm:react@18.3.1'
import { renderAsync } from 'npm:@react-email/components@0.0.22'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SignupEmail } from '../_shared/email-templates/signup.tsx'
import { InviteEmail } from '../_shared/email-templates/invite.tsx'
import { MagicLinkEmail } from '../_shared/email-templates/magic-link.tsx'
import { RecoveryEmail } from '../_shared/email-templates/recovery.tsx'
import { EmailChangeEmail } from '../_shared/email-templates/email-change.tsx'
import { ReauthenticationEmail } from '../_shared/email-templates/reauthentication.tsx'
import { AuthNoticeEmail } from '../_shared/email-templates/auth-notice.tsx'
import { APP_NAME, SITE_URL, defaultRedirectTo } from '../_shared/email/config.ts'
import { appOriginFor, confirmationUrlFor, planSends, SUBJECTS, type AuthEmailData } from './urls.ts'
import { defaultTransport, sendEmail } from '../_shared/email/transport.ts'
import { isRecipientSuppressed, recordSend } from '../_shared/email/suppression.ts'
import { verifyStandardWebhook } from '../_shared/email/webhooks.ts'

// Supabase Auth "Send Email" hook (Standard Webhooks signed). It replaces the
// platform mailer: every authentication email for this project is rendered here
// and delivered through the configured transport.
//   Dashboard → Authentication → Auth Hooks → Send Email (HTTPS) → this function
//   Secret: SEND_EMAIL_HOOK_SECRET   Transport: EMAIL_PROVIDER (+ RESEND_API_KEY)

interface AuthEmailPayload {
  user: { id: string; email?: string; new_email?: string }
  // The hook's input table names the object `email`; Supabase's worked example
  // destructures `email_data`. Accept both.
  email?: AuthEmailData
  email_data?: AuthEmailData
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function makeLoggingClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('EDGE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return url && key ? createClient(url, key) : null
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const payload = await req.text()
  if (!(await verifyStandardWebhook(payload, req.headers, Deno.env.get('SEND_EMAIL_HOOK_SECRET') ?? ''))) {
    return json({ error: 'Invalid webhook signature' }, 401)
  }

  let hook: AuthEmailPayload
  try { hook = JSON.parse(payload) } catch { return json({ error: 'Invalid JSON' }, 400) }
  const data = hook.email ?? hook.email_data
  const type = data?.email_action_type ?? ''
  if (!data || !type || !hook.user?.email) return json({ error: 'Unsupported payload' }, 400)

  const sends = planSends({ user: hook.user, data })

  const logging = makeLoggingClient()
  let failed = false

  for (const send of sends) {
    const templateName = `auth:${type}`
    if (logging && await isRecipientSuppressed(logging, send.to)) {
      await recordSend(logging, { templateName, recipientEmail: send.to, status: 'suppressed', errorMessage: 'Recipient is suppressed' })
      continue
    }
    try {
      const appOrigin = appOriginFor(send.data, SITE_URL)
      const confirmationUrl = confirmationUrlFor(send.data, appOrigin, Deno.env.get('SUPABASE_URL') ?? '', defaultRedirectTo('/home')) ?? appOrigin
      const token = send.data.token ?? ''
      const props = { siteName: APP_NAME, siteUrl: appOrigin, confirmationUrl, recipient: send.to, token, oldEmail: hook.user.email ?? '', email: send.to, newEmail: hook.user.new_email ?? send.to }
      let element: React.ReactElement
      switch (type) {
        case 'signup': element = React.createElement(SignupEmail, props); break
        case 'invite': element = React.createElement(InviteEmail, props); break
        case 'magiclink': element = React.createElement(MagicLinkEmail, props); break
        case 'recovery': element = React.createElement(RecoveryEmail, props); break
        case 'email_change': element = React.createElement(EmailChangeEmail, props); break
        case 'reauthentication': element = React.createElement(ReauthenticationEmail, { token }); break
        case 'password_changed_notification':
          element = React.createElement(AuthNoticeEmail, { siteName: APP_NAME, siteUrl: appOrigin, heading: 'Password changed' },
            'The password for your account was just changed. If this was you, no further action is needed. If you did not do this, reset your password immediately and contact your administrator.')
          break
        case 'email_changed_notification':
          element = React.createElement(AuthNoticeEmail, { siteName: APP_NAME, siteUrl: appOrigin, heading: 'Email changed' },
            `The email address on your account was changed to ${send.to}. If this was you, no further action is needed.`)
          break
        default:
          element = React.createElement(AuthNoticeEmail, { siteName: APP_NAME, siteUrl: appOrigin, heading: 'Account update' },
            'A change was made to your account. If this was you, no further action is needed.')
      }
      const html = await renderAsync(element)
      const text = await renderAsync(element, { plainText: true })
      const outcome = await sendEmail(
        {
          to: send.to,
          subject: SUBJECTS[type] ?? `${APP_NAME}: ${type.replace(/_/g, ' ')}`,
          html,
          text,
          idempotencyKey: `${hook.user.id}:${type}:${send.variant}`,
          tags: { auth: type },
        },
        defaultTransport(),
      )
      await recordSend(logging, { templateName, recipientEmail: send.to, status: 'sent', messageId: outcome.providerMessageId })
    } catch (error) {
      failed = true
      const message = error instanceof Error ? error.message : 'send_failed'
      console.error('auth email send failed', { type, message })
      await recordSend(logging, { templateName, recipientEmail: send.to, status: 'failed', errorMessage: message })
    }
  }

  // A non-2xx answer makes Supabase fall back to its built-in mailer, so the
  // user still receives the email even when the provider is down.
  return failed ? json({ error: 'send_failed' }, 500) : json({})
})
