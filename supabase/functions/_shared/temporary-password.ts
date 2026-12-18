const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const DIGITS = '0123456789'

async function hmacBytes(secret: string, value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(value),
  )
  return new Uint8Array(signature)
}

function selectCharacters(
  bytes: Uint8Array,
  start: number,
  length: number,
  alphabet: string,
): string {
  return Array.from(
    bytes.slice(start, start + length),
    (value) => alphabet[value % alphabet.length],
  ).join('')
}

export async function deriveTemporaryPassword(
  userId: string,
  cycleId: string,
  secret: string,
): Promise<string> {
  const bytes = await hmacBytes(secret, `temporary-password:v1:${userId}:${cycleId}`)
  const first = selectCharacters(bytes, 0, 4, LETTERS)
  const second = selectCharacters(bytes, 4, 4, LETTERS)
  const third = selectCharacters(bytes, 8, 4, LETTERS)
  const fourth = selectCharacters(bytes, 12, 4, LETTERS)
  const fifth = selectCharacters(bytes, 16, 4, LETTERS)
  const sixth = selectCharacters(bytes, 20, 4, LETTERS)
  const digits = selectCharacters(bytes, 24, 4, DIGITS)
  return `Fawz-${first}-${second}-${third}-${fourth}-${fifth}-${sixth}-${digits}`
}

export async function completionCandidateKey(
  userId: string,
  cycleId: string,
  password: string,
  secret: string,
): Promise<string> {
  const bytes = await hmacBytes(
    secret,
    `password-completion:v1:${userId}:${cycleId}:${password}`,
  )
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

export function constantTimeTextEqual(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left)
  const rightBytes = new TextEncoder().encode(right)
  const length = Math.max(leftBytes.length, rightBytes.length)
  let difference = leftBytes.length ^ rightBytes.length
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0)
  }
  return difference === 0
}
