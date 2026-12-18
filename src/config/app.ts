/**
 * Single source of truth for product identity and instance configuration.
 * Pages import from here — never hardcode the product name, support address or
 * timezone in a component. Build-time values come from VITE_* variables
 * (see .env.example and docs/CONFIGURATION.md).
 */
const env = import.meta.env;

export const APP_NAME = 'Fawz';
export const APP_NAME_AR = 'فوز';
export const TAGLINE_EN = 'The open-source tournament operating system';
export const TAGLINE_AR = 'منظومة البطولات المفتوحة المصدر';
export const TAGLINE_SHORT_EN = 'From the draw to the win';
export const TAGLINE_SHORT_AR = 'من القرعة إلى الفوز';

/** Optional organizer line shown next to the brand (e.g. "Northside Sports Club"). */
export const ORGANIZER_NAME: string = String(env.VITE_ORGANIZER_NAME ?? '').trim();

/** Where participants ask for help. Used in UI footers and mail-to links. */
export const SUPPORT_EMAIL: string = String(env.VITE_SUPPORT_EMAIL ?? '').trim() || 'support@example.com';

/** Verified sender domain of the transactional mailer (shown in "whitelist us" helpers). */
export const EMAIL_SENDER_DOMAIN: string = String(env.VITE_EMAIL_SENDER_DOMAIN ?? '').trim();

/** IANA timezone the tournament operates in (admin inputs, schedules, displays). */
export const APP_TIMEZONE: string = String(env.VITE_APP_TIMEZONE ?? '').trim() || 'UTC';

export const COPYRIGHT = `© ${new Date().getFullYear()} ${APP_NAME}`;

export const appName = (lang: 'ar' | 'en') => (lang === 'ar' ? APP_NAME_AR : APP_NAME);
