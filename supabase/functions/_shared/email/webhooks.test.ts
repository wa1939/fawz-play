import { describe, expect, it } from 'vitest'
import { verifyStandardWebhook, parseWebhookSecret, parseDeliveryEvent, hmacSha256Base64, decodeBase64 } from './webhooks.ts'

const SECRET = 'v1,whsec_' + Buffer.from('unit-test-secret-key').toString('base64')
const NOW = 1_700_000_000_000

async function sign(payload: string, id: string, timestamp: string, secret = SECRET) {
  const key = parseWebhookSecret(secret) as string
  return `v1,${await hmacSha256Base64(decodeBase64(key), `${id}.${timestamp}.${payload}`)}`
}

describe('Standard Webhooks verification', () => {
  it('accepts a valid Supabase-style (webhook-*) signature', async () => {
    const payload = JSON.stringify({ hello: 'world' })
    const ts = String(NOW / 1000)
    const headers = new Headers({ 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': await sign(payload, 'msg_1', ts) })
    expect(await verifyStandardWebhook(payload, headers, SECRET, { nowMs: NOW })).toBe(true)
  })

  it('accepts a valid Svix-style (svix-*) signature used by Resend', async () => {
    const payload = '{"type":"email.bounced"}'
    const ts = String(NOW / 1000)
    const headers = new Headers({ 'svix-id': 'msg_2', 'svix-timestamp': ts, 'svix-signature': await sign(payload, 'msg_2', ts) })
    expect(await verifyStandardWebhook(payload, headers, SECRET, { nowMs: NOW })).toBe(true)
  })

  it('rejects tampered payloads, wrong secrets, stale timestamps and missing headers', async () => {
    const payload = '{"a":1}'
    const ts = String(NOW / 1000)
    const signature = await sign(payload, 'msg_3', ts)
    const good = { 'webhook-id': 'msg_3', 'webhook-timestamp': ts, 'webhook-signature': signature }
    expect(await verifyStandardWebhook('{"a":2}', new Headers(good), SECRET, { nowMs: NOW })).toBe(false)
    expect(await verifyStandardWebhook(payload, new Headers(good), 'v1,whsec_' + Buffer.from('other').toString('base64'), { nowMs: NOW })).toBe(false)
    expect(await verifyStandardWebhook(payload, new Headers(good), SECRET, { nowMs: NOW + 10 * 60_000 })).toBe(false)
    expect(await verifyStandardWebhook(payload, new Headers({ 'webhook-id': 'msg_3', 'webhook-timestamp': ts }), SECRET, { nowMs: NOW })).toBe(false)
    expect(await verifyStandardWebhook(payload, new Headers(good), '', { nowMs: NOW })).toBe(false)
  })

  it('parses secrets in the v1,whsec_ / whsec_ / bare forms and rejects junk', () => {
    expect(parseWebhookSecret('v1,whsec_abc')).toBe('abc')
    expect(parseWebhookSecret('whsec_abc')).toBe('abc')
    expect(parseWebhookSecret('abc')).toBe('abc')
    expect(parseWebhookSecret('v1,somethingelse')).toBeNull()
    expect(parseWebhookSecret('')).toBeNull()
  })
})

describe('Resend delivery event normalization', () => {
  it('reads recipients from data.to[] for email events', () => {
    const event = parseDeliveryEvent({
      type: 'email.bounced',
      created_at: '2026-11-22T23:41:12.126Z',
      data: { email_id: 'e1', message_id: '<m@example.com>', to: ['Bounced@Example.com'], bounce: { message: 'mailbox unavailable', type: 'Permanent' }, tags: { template: 'auth:invite' } },
    })
    expect(event).toMatchObject({ type: 'email.bounced', recipients: ['bounced@example.com'], reason: 'bounce', messageId: '<m@example.com>', detail: 'mailbox unavailable' })
    expect(parseDeliveryEvent({ type: 'email.complained', data: { to: ['a@example.com'] } })).toMatchObject({ reason: 'complaint' })
  })

  it('reads data.email for suppression events and maps the origin to a reason', () => {
    expect(parseDeliveryEvent({ type: 'suppression.added', data: { id: 's1', email: 'x@example.com', origin: 'complaint' } })).toMatchObject({ reason: 'complaint', recipients: ['x@example.com'], eventId: 's1' })
    expect(parseDeliveryEvent({ type: 'suppression.added', data: { email: 'y@example.com', origin: 'bounce' } })).toMatchObject({ reason: 'bounce' })
    expect(parseDeliveryEvent({ type: 'suppression.added', data: { email: 'z@example.com', origin: 'manual' } })).toMatchObject({ reason: 'unsubscribe' })
  })

  it('ignores unrelated or malformed events', () => {
    expect(parseDeliveryEvent({ type: 'email.sent', data: { to: ['a@example.com'] } })).toBeNull()
    expect(parseDeliveryEvent(null)).toBeNull()
    expect(parseDeliveryEvent('nope')).toBeNull()
    expect(parseDeliveryEvent({ type: 'email.bounced', data: {} })).toMatchObject({ recipients: [] })
  })
})
