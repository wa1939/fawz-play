// Bilingual + i18n formatting helpers.
// Keep numbers Latin even in Arabic (matches 365Scores style).

export type Lang = 'ar' | 'en';

export function pick<T = string>(row: any, ar: string, en: string, lang: Lang, fallback = ''): string {
  if (!row) return fallback;
  const a = row[ar];
  const b = row[en];
  if (lang === 'ar') return (a as string) || (b as string) || fallback;
  return (b as string) || (a as string) || fallback;
}

export function bilingual(ar?: string | null, en?: string | null, lang: Lang = 'en', fallback = ''): string {
  if (lang === 'ar') return (ar || en || fallback) as string;
  return (en || ar || fallback) as string;
}

// Normalize any string: turn literal "\n" escape sequences into real newlines.
export function unescapeText(s?: string | null): string {
  if (!s) return '';
  return String(s).replace(/\\n/g, '\n').replace(/\\t/g, '\t');
}

// Instance timezone (IANA) — see docs/CONFIGURATION.md.
const tz = { timeZone: APP_TIMEZONE } as const;
// Force Gregorian (ميلادي) calendar in Arabic; ar-SA defaults to Hijri.
const AR = 'ar-SA-u-ca-gregory-nu-latn';
const arDate = new Intl.DateTimeFormat(AR, { ...tz, month: 'short', day: 'numeric' });
const enDate = new Intl.DateTimeFormat('en-US', { ...tz, month: 'short', day: 'numeric' });
const arDateTime = new Intl.DateTimeFormat(AR, { ...tz, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const enDateTime = new Intl.DateTimeFormat('en-US', { ...tz, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const arTime = new Intl.DateTimeFormat(AR, { ...tz, hour: '2-digit', minute: '2-digit' });
const enTime = new Intl.DateTimeFormat('en-US', { ...tz, hour: '2-digit', minute: '2-digit' });
const arWeekday = new Intl.DateTimeFormat(AR, { ...tz, weekday: 'long', day: 'numeric', month: 'short' });
const enWeekday = new Intl.DateTimeFormat('en-US', { ...tz, weekday: 'long', day: 'numeric', month: 'short' });

export function fmtDate(d: Date | string | null | undefined, lang: Lang): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return '';
  return (lang === 'ar' ? arDate : enDate).format(date);
}

export function fmtDateTime(d: Date | string | null | undefined, lang: Lang): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return '';
  return (lang === 'ar' ? arDateTime : enDateTime).format(date);
}

export function fmtTime(d: Date | string | null | undefined, lang: Lang): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return '';
  return (lang === 'ar' ? arTime : enTime).format(date);
}

/** Time, or "from–to" window when an end is set. */
export function fmtTimeWindow(start: string | null | undefined, end: string | null | undefined, lang: Lang): string {
  const s = fmtTime(start, lang);
  const e = fmtTime(end, lang);
  if (!s || !e) return s;
  return lang === 'ar' ? `من ${s} إلى ${e}` : `${s} – ${e}`;
}

/** Date+time, or date with "from–to" window when an end is set. */
export function fmtDateTimeWindow(start: string | null | undefined, end: string | null | undefined, lang: Lang): string {
  if (!end || !fmtTime(end, lang)) return fmtDateTime(start, lang);
  return `${fmtDate(start, lang)} • ${fmtTimeWindow(start, end, lang)}`;
}

export function fmtWeekday(d: Date | string | null | undefined, lang: Lang): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return '';
  return (lang === 'ar' ? arWeekday : enWeekday).format(date);
}

export function dayKey(d: Date | string | null | undefined): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toISOString().slice(0, 10);
}

// Match status chip label
import { presentMatchStatus } from '@/features/tournament/presentation/matchStatus';
import { APP_TIMEZONE } from '@/config/app';

/** @deprecated Prefer presentMatchStatus/MatchStatusBadge in new UI. */
export function statusLabel(status: string, _isLive: boolean, minute: number | null, period: string | null, lang: Lang) {
  return presentMatchStatus(status, lang, { minute, period });
}
