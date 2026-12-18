const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISSUER = "fawz";
const AUDIENCE = "match-attendance";

export type QrClaims = { v: 1; iss: typeof ISSUER; aud: typeof AUDIENCE; sub: string; iat: number; exp: number; nonce: string };
export class QrTokenError extends Error { constructor() { super("Invalid or expired QR token"); this.name = "QrTokenError"; } }

function base64Url(bytes: Uint8Array): string {
  let value = "";
  bytes.forEach((byte) => { value += String.fromCharCode(byte); });
  return btoa(value).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new QrTokenError();
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  try { return Uint8Array.from(atob(normalized), (char) => char.charCodeAt(0)); } catch { throw new QrTokenError(); }
}
function assertSecret(secret: string) { if (encoder.encode(secret).length < 32) throw new Error("QR_TOKEN_SIGNING_SECRET must be at least 32 bytes"); }
async function signature(input: string, secret: string) {
  assertSecret(secret);
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(input)));
}
function constantTimeEqual(left: Uint8Array, right: Uint8Array) {
  const length = Math.max(left.length, right.length); let diff = left.length ^ right.length;
  for (let i = 0; i < length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

export async function issueQrToken(subject: string, secret: string, nowMs = Date.now(), random = crypto.getRandomValues(new Uint8Array(16))) {
  if (!UUID.test(subject)) throw new QrTokenError();
  const now = Math.floor(nowMs / 1000);
  const claims: QrClaims = { v: 1, iss: ISSUER, aud: AUDIENCE, sub: subject, iat: now, exp: now + 60, nonce: base64Url(random) };
  const header = base64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = base64Url(encoder.encode(JSON.stringify(claims)));
  const input = `${header}.${payload}`;
  return { token: `${input}.${base64Url(await signature(input, secret))}`, claims };
}

export async function verifyQrToken(token: string, secret: string, nowMs = Date.now()): Promise<QrClaims> {
  try {
    if (token.length > 2048) throw new QrTokenError();
    const [headerPart, payloadPart, signaturePart, extra] = token.split(".");
    if (!headerPart || !payloadPart || !signaturePart || extra) throw new QrTokenError();
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(headerPart)));
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(payloadPart))) as QrClaims;
    const expected = await signature(`${headerPart}.${payloadPart}`, secret);
    if (!constantTimeEqual(expected, decodeBase64Url(signaturePart))) throw new QrTokenError();
    const now = Math.floor(nowMs / 1000);
    if (header?.alg !== "HS256" || header?.typ !== "JWT" || claims?.v !== 1 || claims?.iss !== ISSUER || claims?.aud !== AUDIENCE || !UUID.test(claims?.sub) || !Number.isInteger(claims?.iat) || !Number.isInteger(claims?.exp) || claims.exp - claims.iat !== 60 || claims.iat > now + 5 || claims.exp <= now || typeof claims.nonce !== "string" || claims.nonce.length < 20) throw new QrTokenError();
    return claims;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("QR_TOKEN_SIGNING_SECRET")) throw error;
    throw new QrTokenError();
  }
}
