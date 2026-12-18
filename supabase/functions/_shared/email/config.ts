// Instance identity and redirect policy for Edge Functions. Everything is
// environment-driven so the same code serves any deployment (see docs/CONFIGURATION.md).
// Deno-first, Node-compatible so the module can be imported by the unit-test project.
const env = (name: string) => {
  const denoValue = typeof Deno !== 'undefined' && Deno.env ? Deno.env.get(name) : undefined;
  const nodeValue = typeof process !== 'undefined' && process.env ? process.env[name] : undefined;
  return String(denoValue ?? nodeValue ?? '').trim();
};

export const APP_NAME = env('APP_NAME') || 'Fawz';
export const SUPPORT_EMAIL = env('SUPPORT_EMAIL') || 'support@example.com';

export type EmailProvider = 'resend' | 'console';
export const EMAIL_PROVIDER: EmailProvider = env('EMAIL_PROVIDER').toLowerCase() === 'console' ? 'console' : 'resend';
export const RESEND_API_KEY = env('RESEND_API_KEY') || undefined;
export const EMAIL_FROM = env('EMAIL_FROM') || `${APP_NAME} <onboarding@resend.dev>`;

export function normalizeOrigin(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export const SITE_URL: string | undefined = normalizeOrigin(env('SITE_URL'));

const LOCAL_DEV_ORIGINS = ['http://localhost:8080', 'http://127.0.0.1:4173'];
const isLocalSite = !SITE_URL || /(^|\/\/)(localhost|127\.0\.0\.1)(:|$)/.test(SITE_URL);

/** Origins allowed as auth redirect targets: the site itself, local dev when the site is local, plus ALLOWED_REDIRECT_ORIGINS. */
export const ALLOWED_REDIRECT_ORIGINS: string[] = [
  ...new Set([
    SITE_URL,
    ...(isLocalSite ? LOCAL_DEV_ORIGINS : []),
    ...env('ALLOWED_REDIRECT_ORIGINS').split(',').map((item) => normalizeOrigin(item)).filter((item): item is string => !!item),
  ].filter((item): item is string => !!item)),
];

/** Validated redirect target, or undefined when the input is not an allowed http(s) origin. */
export function optionalRedirectTo(input: unknown): string | undefined {
  if (typeof input !== 'string' || !input) return undefined;
  try {
    const url = new URL(input);
    return (url.protocol === 'https:' || url.protocol === 'http:') && ALLOWED_REDIRECT_ORIGINS.includes(url.origin)
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function sanitizeRedirectTo(input: unknown, fallback: string): string {
  return optionalRedirectTo(input) ?? fallback;
}

/** Absolute URL for an app path on the configured site (local dev fallback). */
export function defaultRedirectTo(pathname: string): string {
  return `${SITE_URL ?? 'http://localhost:8080'}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}
