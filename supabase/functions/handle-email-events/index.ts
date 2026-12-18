import { createClient } from 'npm:@supabase/supabase-js@2'
import { parseDeliveryEvent, verifyStandardWebhook, type DeliveryEvent } from '../_shared/email/webhooks.ts'

// Resend delivery-events webhook (Svix-signed). Bounces and complaints become
// rows in suppressed_emails so every sender skips that address from then on.

const supabaseUrl = Deno.env.get('SUPABASE_URL')
const serviceKey = Deno.env.get('EDGE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const supabase = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey) : null

const LOG_STATUS = { bounce: 'bounced', complaint: 'complained', unsubscribe: 'suppressed' } as const
const LOG_MESSAGE = {
  bounce: 'Permanent bounce — email address is invalid or rejected',
  complaint: 'Spam complaint — recipient marked email as spam',
  unsubscribe: 'Recipient unsubscribed or was suppressed by the provider',
} as const

async function record(event: DeliveryEvent, recipient: string) {
  if (!supabase) throw new Error('service credentials missing')
  const reason = event.reason ?? 'bounce'
  const { error: suppressError } = await supabase
    .from('suppressed_emails')
    .upsert(
      { email: recipient, reason, metadata: { type: event.type, detail: event.detail ?? null } },
      { onConflict: 'email' }
    )
  if (suppressError) {
    console.error('Failed to upsert suppressed email', { code: suppressError.code })
    throw new Error('suppression_write_failed')
  }

  const { error: logError } = await supabase.from('email_send_log').insert({
    message_id: event.messageId ?? event.eventId ?? null,
    template_name: 'system',
    recipient_email: recipient,
    status: LOG_STATUS[reason],
    error_message: LOG_MESSAGE[reason],
    metadata: { type: event.type },
  })
  if (logError) {
    console.error('Failed to insert email_send_log', { code: logError.code })
    throw new Error('send_log_write_failed')
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const payload = await req.text()
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET') ?? ''
  if (!(await verifyStandardWebhook(payload, req.headers, secret))) {
    return new Response(JSON.stringify({ error: 'Invalid signature' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
  }

  let body: unknown
  try { body = JSON.parse(payload) } catch { return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: { 'Content-Type': 'application/json' } }) }

  const event = parseDeliveryEvent(body)
  if (!event) return new Response(JSON.stringify({ ignored: true }), { headers: { 'Content-Type': 'application/json' } })

  for (const recipient of event.recipients) {
    await record(event, recipient)
  }
  return new Response(JSON.stringify({ ok: true, recipients: event.recipients.length }), { headers: { 'Content-Type': 'application/json' } })
})
