import { APP_TIMEZONE } from '@/config/app';

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** True when `timeZone` is a valid IANA zone name (e.g. "Asia/Riyadh"). */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** UTC offset of `timeZone` at the given instant, in minutes (handles DST). */
export function zoneOffsetMinutes(timeZone: string, instantMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const wallClockAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((wallClockAsUtc - Math.floor(instantMs / 1000) * 1000) / 60_000);
}

function parseLocal(value: string, timeZone: string) {
  const match = LOCAL_PATTERN.exec(value);
  if (!match) throw new Error(`Invalid local date/time for ${timeZone}`);
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (month < 1 || month > 12 || hour > 23 || minute > 59) throw new Error(`Invalid local date/time for ${timeZone}`);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wall);
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute
  ) throw new Error(`Invalid local date/time for ${timeZone}`);
  return wall;
}

/** Wall-clock input from an admin datetime-local field (in `timeZone`) → ISO instant. */
export function localToIso(value: string, timeZone: string = APP_TIMEZONE): string {
  const wall = parseLocal(value, timeZone);
  const firstGuess = wall - zoneOffsetMinutes(timeZone, wall) * 60_000;
  const offset = zoneOffsetMinutes(timeZone, firstGuess);
  return new Date(wall - offset * 60_000).toISOString();
}

/** ISO instant → wall-clock string in `timeZone` for a datetime-local input. */
export function isoToLocal(value: string | null, timeZone: string = APP_TIMEZONE): string {
  if (!value) return '';
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) throw new Error('Invalid instant');
  const local = new Date(instant.getTime() + zoneOffsetMinutes(timeZone, instant.getTime()) * 60_000);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

/** Human-readable date/time in `timeZone`. */
export function formatAppDateTime(value: string | null, locale: 'ar-SA' | 'en-GB' = 'en-GB', timeZone: string = APP_TIMEZONE): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale, {
    timeZone, dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}
