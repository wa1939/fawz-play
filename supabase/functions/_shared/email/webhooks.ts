// Standard Webhooks signature verification (the scheme used by Supabase Auth
// Hooks and by Resend/Svix). Pure WebCrypto — no SDK.
export interface WebhookHeadersLike {
  get(name: string): string | null;
}

export interface VerifyOptions {
  nowMs?: number;
  toleranceSeconds?: number;
}

const encoder = new TextEncoder();

/** Accepts `v1,whsec_<key>`, `whsec_<key>` or a bare base64 key. */
export function parseWebhookSecret(secret: string): string | null {
  const text = secret.trim();
  if (!text) return null;
  const match = /whsec_([A-Za-z0-9+/=_-]+)/.exec(text);
  if (match) return match[1];
  return text.includes(',') ? null : text;
}

export function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export async function hmacSha256Base64(key: Uint8Array, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
  return encodeBase64(new Uint8Array(signature));
}

export function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

/** Reads `webhook-*` (Supabase) or `svix-*` (Resend/Svix) headers interchangeably. */
export function readWebhookHeaders(headers: WebhookHeadersLike) {
  return {
    id: headers.get('webhook-id') ?? headers.get('svix-id'),
    timestamp: headers.get('webhook-timestamp') ?? headers.get('svix-timestamp'),
    signature: headers.get('webhook-signature') ?? headers.get('svix-signature'),
  };
}

export async function verifyStandardWebhook(
  payload: string,
  headers: WebhookHeadersLike,
  secret: string,
  options: VerifyOptions = {},
): Promise<boolean> {
  const key = parseWebhookSecret(secret);
  if (!key) return false;
  const { id, timestamp, signature } = readWebhookHeaders(headers);
  if (!id || !timestamp || !signature) return false;

  const seconds = Number(timestamp);
  const nowMs = options.nowMs ?? Date.now();
  const toleranceMs = (options.toleranceSeconds ?? 300) * 1000;
  if (!Number.isFinite(seconds) || Math.abs(nowMs - seconds * 1000) > toleranceMs) return false;

  const expected = await hmacSha256Base64(decodeBase64(key), `${id}.${timestamp}.${payload}`);
  return signature
    .split(' ')
    .map((part) => part.trim())
    .filter(Boolean)
    .some((part) => {
      const [version, value] = part.split(',');
      return version === 'v1' && !!value && timingSafeEqual(value, expected);
    });
}

export type SuppressionReason = 'bounce' | 'complaint' | 'unsubscribe';

export interface DeliveryEvent {
  type: string;
  eventId?: string;
  messageId?: string;
  recipients: string[];
  reason?: SuppressionReason;
  detail?: string;
}

const asRecipients = (value: unknown): string[] => {
  if (typeof value === 'string') return value.trim() ? [value.trim().toLowerCase()] : [];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string').map((item) => item.trim().toLowerCase()).filter(Boolean);
  return [];
};

/**
 * Normalizes Resend delivery webhooks (`email.bounced`, `email.complained`,
 * `email.suppressed`, `suppression.added`) into a DeliveryEvent. Recipients live
 * in `data.to[]` for email events and `data.email` for suppression events.
 */
export function parseDeliveryEvent(body: unknown): DeliveryEvent | null {
  if (!body || typeof body !== 'object') return null;
  const event = body as { type?: unknown; id?: unknown; data?: Record<string, unknown> };
  const type = typeof event.type === 'string' ? event.type : '';
  const data = event.data ?? {};
  const recipients = asRecipients(data.email).length ? asRecipients(data.email) : asRecipients(data.to);
  const messageId = typeof data.message_id === 'string' ? data.message_id : typeof data.email_id === 'string' ? data.email_id : undefined;
  const detail = typeof (data.bounce as { message?: unknown } | undefined)?.message === 'string'
    ? (data.bounce as { message: string }).message
    : typeof data.origin === 'string' ? data.origin : undefined;

  if (type === 'email.bounced') return { type, eventId: typeof event.id === 'string' ? event.id : undefined, messageId, recipients, reason: 'bounce', detail };
  if (type === 'email.complained') return { type, eventId: typeof event.id === 'string' ? event.id : undefined, messageId, recipients, reason: 'complaint', detail };
  if (type === 'email.suppressed' || type === 'suppression.added') {
    const origin = typeof data.origin === 'string' ? data.origin : '';
    const reason: SuppressionReason = origin === 'complaint' ? 'complaint' : origin === 'bounce' ? 'bounce' : 'unsubscribe';
    return { type, eventId: typeof event.id === 'string' ? event.id : typeof data.id === 'string' ? data.id : undefined, messageId, recipients, reason, detail };
  }
  return null;
}
