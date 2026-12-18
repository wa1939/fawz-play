// Email transport adapter. `resend` talks to the Resend HTTP API; `console` only
// logs, for local development. Provider failures raise EmailSendError with a
// stable `code` so callers can branch (e.g. retry on `rate_limited`).
import { EMAIL_FROM, EMAIL_PROVIDER, RESEND_API_KEY } from './config.ts';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Stable key: the provider dedupes retries with it. */
  idempotencyKey?: string;
  tags?: Record<string, string>;
}

export type SendOutcome = { sent: true; providerMessageId?: string };

export class EmailSendError extends Error {
  code: string;
  status?: number;
  retryAfterSeconds?: number;

  constructor(code: string, message?: string, status?: number, retryAfterSeconds?: number) {
    super(message ?? code);
    this.name = 'EmailSendError';
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface TransportConfig {
  provider: 'resend' | 'console';
  from: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export interface ResendPayload {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
  tags?: Array<{ name: string; value: string }>;
}

export function buildResendPayload(from: string, message: EmailMessage): ResendPayload {
  const tags = Object.entries(message.tags ?? {}).map(([name, value]) => ({ name, value }));
  return {
    from,
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
    ...(message.replyTo ? { reply_to: message.replyTo } : {}),
    ...(tags.length ? { tags } : {}),
  };
}

export function parseResendResponse(
  status: number,
  headers: { get(name: string): string | null },
  body: unknown,
): { ok: true; providerMessageId?: string } | { ok: false; code: string; retryAfterSeconds?: number } {
  if (status >= 200 && status < 300) {
    const id = (body as { id?: unknown } | null)?.id;
    return { ok: true, ...(typeof id === 'string' ? { providerMessageId: id } : {}) };
  }
  const name = (body as { name?: unknown } | null)?.name;
  const code = typeof name === 'string' && name ? name : `http_${status}`;
  const retryAfter = Number(headers.get('retry-after'));
  return {
    ok: false,
    code: status === 429 ? 'rate_limited' : code,
    ...(status === 429 && Number.isFinite(retryAfter) ? { retryAfterSeconds: retryAfter } : {}),
  };
}

export async function sendEmail(message: EmailMessage, config: TransportConfig): Promise<SendOutcome> {
  if (config.provider === 'console') {
    const [local, domain] = message.to.split('@');
    console.log('[email:console]', JSON.stringify({
      to: `${local.slice(0, 1)}***@${domain}`,
      subject: message.subject,
      idempotencyKey: message.idempotencyKey ?? null,
    }));
    return { sent: true };
  }
  if (!config.apiKey) throw new EmailSendError('provider_not_configured', 'RESEND_API_KEY is not configured');

  const payload = buildResendPayload(config.from, message);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };
  if (message.idempotencyKey) {
    headers['Idempotency-Key'] = message.idempotencyKey;
    headers['X-Entity-Ref-ID'] = message.idempotencyKey;
  }

  let response: Response;
  try {
    response = await (config.fetchImpl ?? fetch)('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new EmailSendError('network_error', error instanceof Error ? error.message : 'fetch failed');
  }

  const body = await response.json().catch(() => null);
  const result = parseResendResponse(response.status, response.headers, body);
  if (!result.ok) throw new EmailSendError(result.code, `Resend rejected the send (${result.code})`, response.status, result.retryAfterSeconds);
  return { sent: true, providerMessageId: result.providerMessageId };
}

export const defaultTransport = (): TransportConfig => ({
  provider: EMAIL_PROVIDER,
  from: EMAIL_FROM,
  apiKey: RESEND_API_KEY,
});
