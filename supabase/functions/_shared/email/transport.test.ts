import { describe, expect, it } from 'vitest'
import { buildResendPayload, parseResendResponse, sendEmail, EmailSendError } from './transport.ts'

const message = { to: 'player@example.com', subject: 'Kick-off', html: '<p>Hi</p>', text: 'Hi', replyTo: 'ops@example.com', idempotencyKey: 'invite:123', tags: { template: 'auth:invite' } }

describe('Resend transport', () => {
  it('builds the provider payload without leaking idempotency keys into the body', () => {
    const payload = buildResendPayload('Fawz <no-reply@example.com>', message)
    expect(payload).toEqual({
      from: 'Fawz <no-reply@example.com>',
      to: ['player@example.com'],
      subject: 'Kick-off',
      html: '<p>Hi</p>',
      text: 'Hi',
      reply_to: 'ops@example.com',
      tags: [{ name: 'template', value: 'auth:invite' }],
    })
    expect(JSON.stringify(payload)).not.toContain('invite:123')
  })

  it('maps provider responses to stable outcomes', () => {
    expect(parseResendResponse(200, new Headers(), { id: 're_123' })).toEqual({ ok: true, providerMessageId: 're_123' })
    expect(parseResendResponse(429, new Headers({ 'retry-after': '30' }), { name: 'rate_limit_exceeded' })).toEqual({ ok: false, code: 'rate_limited', retryAfterSeconds: 30 })
    expect(parseResendResponse(422, new Headers(), { name: 'validation_error' })).toEqual({ ok: false, code: 'validation_error' })
    expect(parseResendResponse(500, new Headers(), null)).toEqual({ ok: false, code: 'http_500' })
  })

  it('sends with the idempotency header and surfaces provider failures as EmailSendError', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} })
      return new Response(JSON.stringify({ id: 're_1' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch
    const outcome = await sendEmail(message, { provider: 'resend', from: 'Fawz <no-reply@example.com>', apiKey: 're_test', fetchImpl })
    expect(outcome).toEqual({ sent: true, providerMessageId: 're_1' })
    const headers = calls[0].init.headers as Record<string, string>
    expect(calls[0].url).toBe('https://api.resend.com/emails')
    expect(headers['Idempotency-Key']).toBe('invite:123')
    expect(headers['Authorization']).toBe('Bearer re_test')

    const failing = (async () => new Response(JSON.stringify({ name: 'validation_error' }), { status: 422 })) as typeof fetch
    await expect(sendEmail(message, { provider: 'resend', from: 'f', apiKey: 'k', fetchImpl: failing })).rejects.toMatchObject({ name: 'EmailSendError', code: 'validation_error', status: 422 })
    await expect(sendEmail(message, { provider: 'resend', from: 'f' })).rejects.toBeInstanceOf(EmailSendError)
  })

  it('console provider never touches the network and masks the recipient', async () => {
    const logged: string[] = []
    const original = console.log
    console.log = (...args: unknown[]) => { logged.push(args.map(String).join(' ')) }
    try {
      const outcome = await sendEmail(message, { provider: 'console', from: 'Fawz <no-reply@example.com>' })
      expect(outcome).toEqual({ sent: true })
    } finally {
      console.log = original
    }
    expect(logged.join('\n')).toContain('p***@example.com')
    expect(logged.join('\n')).not.toContain('player@example.com')
  })
})
