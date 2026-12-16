/** Display formatting — follows the app language (Latin digits in both, like most Egyptian apps). */
import { getLang, translate } from '@/i18n/I18nProvider';

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(kind: 'time' | 'weekday' | 'day' | 'long' | 'monthYear'): Intl.DateTimeFormat {
  const lang = getLang();
  const key = `${lang}:${kind}`;
  let f = cache.get(key);
  if (!f) {
    const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    const opts: Intl.DateTimeFormatOptions = {
      time: { hour: '2-digit', minute: '2-digit', hour12: false } as const,
      weekday: { weekday: 'long' } as const,
      day: { weekday: 'short', day: 'numeric', month: 'short' } as const,
      long: { weekday: 'long', day: 'numeric', month: 'long' } as const,
      monthYear: { month: 'short', year: 'numeric' } as const,
    }[kind];
    f = new Intl.DateTimeFormat(locale, opts);
    cache.set(key, f);
  }
  return f;
}

const asDate = (d: string | Date) => (typeof d === 'string' ? new Date(d) : d);
export const formatTime = (d: string | Date) => fmt('time').format(asDate(d));
export const formatDay = (d: Date) => fmt('day').format(d);
export const formatLongDay = (d: Date) => fmt('long').format(d);
export const weekdayName = (d: Date) => fmt('weekday').format(d);
export const formatMonthYear = (d: Date) => fmt('monthYear').format(d);

/** 452 → "7h 32m" (EN) / "7س 32د" (AR) */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const H = translate('h');
  const M = translate('m');
  if (h === 0) return `${rest}${M}`;
  return rest === 0 ? `${h}${H}` : `${h}${H} ${String(rest).padStart(2, '0')}${M}`;
}

/** Milliseconds → "07:32:05" */
export function formatStopwatch(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** Local calendar key "2026-12-16" (device time zone). */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Monday of the week containing `d`, as a day key. */
export function localWeekKey(d: Date): string {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return localDayKey(copy);
}

export function relativeDayLabel(d: Date, now = new Date()): string {
  const key = localDayKey(d);
  if (key === localDayKey(now)) return translate('today');
  if (key === localDayKey(addLocalDays(now, 1))) return translate('tomorrow');
  if (key === localDayKey(addLocalDays(now, -1))) return translate('yesterday');
  return formatDay(d);
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  return translate(h < 12 ? 'goodMorning' : h < 17 ? 'goodAfternoon' : 'goodEvening');
}

export const startOfLocalDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addLocalDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
