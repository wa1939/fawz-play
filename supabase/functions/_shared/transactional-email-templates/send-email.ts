import * as React from 'npm:react@18.3.1'
import { renderAsync } from 'npm:@react-email/components@0.0.22'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { TEMPLATES } from './registry.ts'
import { defaultTransport, sendEmail, EmailSendError } from '../email/transport.ts'
import { isRecipientSuppressed } from '../email/suppression.ts'

export { EmailSendError }

// Server-only: reads the service role key and provider credentials from the
// environment. Import from Edge Functions only — never expose sending to the browser.

let supabaseAdmin: SupabaseClient | null = null

function getSupabaseAdmin(): SupabaseClient | null {
  if (supabaseAdmin) return supabaseAdmin
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('EDGE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return null
  supabaseAdmin = createClient(url, key)
  return supabaseAdmin
}

export type SendTemplateEmailResult =
  | { sent: true }
  | { sent: false; reason: 'recipient_suppressed' }

export interface SendTemplateEmailOptions {
  templateData?: Record<string, any>
  /** Dedupes retries of the same logical send; defaults to a random UUID (no dedupe). */
  idempotencyKey?: string
  replyTo?: string
}

/**
 * Renders a registered template and sends it through the configured transport
 * (Resend, or console in local development). A recipient present in
 * `suppressed_emails` is an expected outcome ({ sent: false }); every other
 * failure throws EmailSendError, which exposes `.code` and `.retryAfterSeconds`.
 */
export async function sendTemplateEmail(
  templateName: string,
  to: string,
  options: SendTemplateEmailOptions = {}
): Promise<SendTemplateEmailResult> {
  const template = TEMPLATES[templateName]
  if (!template) {
    throw new Error(`Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(', ')}`)
  }

  // Template-level `to` takes precedence — notification templates always
  // send to their fixed address.
  const recipient = template.to || to
  if (!recipient) {
    throw new Error('Recipient is required (the template defines no fixed recipient)')
  }

  const admin = getSupabaseAdmin()
  if (admin && await isRecipientSuppressed(admin, recipient)) {
    return { sent: false, reason: 'recipient_suppressed' }
  }

  const templateData = options.templateData ?? {}
  const element = React.createElement(template.component, templateData)
  const html = await renderAsync(element)
  const text = await renderAsync(element, { plainText: true })
  const subject =
    typeof template.subject === 'function'
      ? template.subject(templateData)
      : template.subject

  await sendEmail(
    {
      to: recipient,
      subject,
      html,
      text,
      replyTo: options.replyTo,
      idempotencyKey: options.idempotencyKey ?? crypto.randomUUID(),
      tags: { template: templateName },
    },
    defaultTransport(),
  )

  return { sent: true }
}
