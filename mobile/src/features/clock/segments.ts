import type { Break } from '@/core/api/types';

export interface Segment {
  start: number;
  end: number;
  kind: 'work' | 'break';
}

interface EntryLike {
  clockIn: string;
  clockOut: string | null;
  breaks: Break[];
}

/**
 * Flattens entries into ordered work/break intervals (epoch ms). Running
 * entries and breaks end at `now`. Shared by the shift ring and the day timeline.
 */
export function toSegments(entries: EntryLike[], now: number): Segment[] {
  const out: Segment[] = [];
  for (const e of entries) {
    const end = e.clockOut ? Date.parse(e.clockOut) : now;
    let cursor = Date.parse(e.clockIn);
    const breaks = [...e.breaks].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
    for (const b of breaks) {
      const bs = Math.max(Date.parse(b.startAt), cursor);
      const be = Math.min(b.endAt ? Date.parse(b.endAt) : now, end);
      if (bs > cursor) out.push({ start: cursor, end: bs, kind: 'work' });
      if (be > bs) out.push({ start: bs, end: be, kind: 'break' });
      cursor = Math.max(cursor, be);
    }
    if (end > cursor) out.push({ start: cursor, end, kind: 'work' });
  }
  return out.sort((a, b) => a.start - b.start);
}

export const DEFAULT_WINDOW_MS = 8 * 3_600_000;

/** The time window the visuals represent: the planned shift, or 8 h from the first clock-in. */
export function shiftWindow(shift: { plannedStart: string; plannedEnd: string } | undefined, segments: Segment[], now: number) {
  if (shift) return { start: Date.parse(shift.plannedStart), end: Date.parse(shift.plannedEnd), planned: true };
  const start = segments[0]?.start ?? now;
  return { start, end: start + DEFAULT_WINDOW_MS, planned: false };
}
