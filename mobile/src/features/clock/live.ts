import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Break, BreakRule, BreakStatus } from '@/core/api/types';

/** Re-renders the calling component every `intervalMs`, paused in background. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = setInterval(() => setNow(Date.now()), intervalMs);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        setNow(Date.now());
        id ??= setInterval(() => setNow(Date.now()), intervalMs);
      } else if (id) {
        clearInterval(id);
        id = null;
      }
    });
    return () => {
      if (id) clearInterval(id);
      sub.remove();
    };
  }, [intervalMs]);
  return now;
}

export interface LiveTotals {
  workedMs: number;
  breakMs: number;
  runningBreakMs: number;
}

/** Worked/break time of an open entry at `serverNow` (ms precision, client-side). */
export function liveTotals(clockIn: string, breaks: Break[], serverNow: number): LiveTotals {
  const start = Date.parse(clockIn);
  let breakMs = 0;
  let runningBreakMs = 0;
  for (const b of breaks) {
    const bs = Math.max(Date.parse(b.startAt), start);
    const be = b.endAt ? Date.parse(b.endAt) : serverNow;
    const d = Math.max(0, be - bs);
    breakMs += d;
    if (!b.endAt) runningBreakMs = d;
  }
  return { workedMs: Math.max(0, serverNow - start - breakMs), breakMs, runningBreakMs };
}

/**
 * Same rule the backend enforces (and the DB trigger mirrors): a rule applies
 * once net worked minutes exceed its threshold. Re-evaluated live between
 * server refreshes so the banner appears the moment a break becomes due.
 */
export function assessBreaks(workedMin: number, takenMin: number, rules: BreakRule[]): BreakStatus {
  const sorted = [...rules].sort((a, b) => a.minWorkMinutes - b.minWorkMinutes);
  let required = 0;
  for (const r of sorted) if (workedMin > r.minWorkMinutes) required = r.requiredBreakMinutes;
  const missing = Math.max(0, required - takenMin);
  const upcoming = sorted.find((r) => r.minWorkMinutes >= workedMin && r.requiredBreakMinutes > takenMin);
  const next = upcoming
    ? {
        atWorkedMinutes: upcoming.minWorkMinutes,
        requiredMinutes: upcoming.requiredBreakMinutes,
        inMinutes: Math.ceil(upcoming.minWorkMinutes - workedMin),
      }
    : null;
  if (missing > 0) {
    return {
      state: 'required',
      requiredMinutes: required,
      takenMinutes: takenMin,
      missingMinutes: Math.ceil(missing),
      next,
      message: `${required} min break required — ${Math.ceil(missing)} min still missing.`,
    };
  }
  if (next && next.inMinutes <= 30) {
    return {
      state: 'due_soon',
      requiredMinutes: required,
      takenMinutes: takenMin,
      missingMinutes: 0,
      next,
      message: `A ${next.requiredMinutes} min break is due in ${next.inMinutes} min.`,
    };
  }
  return { state: 'ok', requiredMinutes: required, takenMinutes: takenMin, missingMinutes: 0, next, message: null };
}
