import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Coffee, Radio, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, type Tone } from '@/components/ui';
import { api, cn, errorMessage, supabase } from '@/lib/core';
import { addDays, fmtDuration, fmtTime, toDateInput } from '@/lib/format';
import type { FloorRow, FloorStatus, Floor } from '@/lib/types';

const HOUR = 3_600_000;

const STATUS: Record<FloorStatus, { label: string; tone: Tone; order: number }> = {
  working: { label: 'Working', tone: 'accent', order: 0 },
  on_break: { label: 'On break', tone: 'warning', order: 1 },
  missing: { label: 'Not clocked in', tone: 'danger', order: 2 },
  scheduled: { label: 'Starts later', tone: 'neutral', order: 3 },
  done: { label: 'Done', tone: 'success', order: 4 },
  off: { label: 'Off today', tone: 'neutral', order: 5 },
};

interface Seg {
  start: number;
  end: number;
  kind: 'work' | 'break';
}

function segmentsOf(row: FloorRow, now: number): Seg[] {
  const out: Seg[] = [];
  for (const e of row.entries) {
    const end = e.clockOut ? Date.parse(e.clockOut) : now;
    let cursor = Date.parse(e.clockIn);
    for (const b of [...e.breaks].sort((a, z) => a.startAt.localeCompare(z.startAt))) {
      const bs = Math.max(Date.parse(b.startAt), cursor);
      const be = Math.min(b.endAt ? Date.parse(b.endAt) : now, end);
      if (bs > cursor) out.push({ start: cursor, end: bs, kind: 'work' });
      if (be > bs) out.push({ start: bs, end: be, kind: 'break' });
      cursor = Math.max(cursor, be);
    }
    if (end > cursor) out.push({ start: cursor, end, kind: 'work' });
  }
  return out;
}

/** Realtime: every clock-in/out/break anywhere refreshes the floor (debounced). */
function useFloorLive(date: string) {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(`floor-${date}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_entries' }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void qc.invalidateQueries({ queryKey: ['floor'] }), 300);
      })
      .subscribe((s) => setLive(s === 'SUBSCRIBED'));
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [date, qc]);
  return live;
}

function useTick(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export default function FloorPage() {
  const [date, setDate] = useState(() => toDateInput(new Date()));
  const [filter, setFilter] = useState<FloorStatus | 'all'>('all');
  const isToday = date === toDateInput(new Date());
  const live = useFloorLive(date);
  const floor = useQuery({
    queryKey: ['floor', date],
    queryFn: () => api.get<Floor>('/reports/floor', { date }),
    refetchInterval: live || !isToday ? false : 30_000,
    placeholderData: (prev) => prev,
  });
  const now = useTick(30_000);

  const counts = useMemo(() => {
    const c: Partial<Record<FloorStatus, number>> = {};
    for (const r of floor.data?.rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [floor.data]);

  const rows = useMemo(
    () =>
      [...(floor.data?.rows ?? [])]
        .filter((r) => filter === 'all' || r.status === filter)
        .sort((a, b) => STATUS[a.status].order - STATUS[b.status].order || a.user.name.localeCompare(b.user.name)),
    [floor.data, filter],
  );

  // Axis: whole hours around every shift and entry of the day (at least 06:00–20:00).
  const axis = useMemo(() => {
    const day = new Date(`${date}T00:00`).getTime();
    let from = day + 6 * HOUR;
    let to = day + 20 * HOUR;
    for (const r of floor.data?.rows ?? []) {
      for (const s of r.shifts) {
        from = Math.min(from, Date.parse(s.plannedStart));
        to = Math.max(to, Date.parse(s.plannedEnd));
      }
      for (const e of r.entries) {
        from = Math.min(from, Date.parse(e.clockIn));
        to = Math.max(to, e.clockOut ? Date.parse(e.clockOut) : now);
      }
    }
    from = Math.floor(from / HOUR) * HOUR;
    to = Math.ceil(to / HOUR) * HOUR;
    return { from, to, hours: Math.round((to - from) / HOUR) };
  }, [floor.data, date, now]);

  const pct = (ms: number) => `${(((ms - axis.from) / (axis.to - axis.from)) * 100).toFixed(3)}%`;
  const width = (a: number, b: number) => `${Math.max(0.3, ((b - a) / (axis.to - axis.from)) * 100).toFixed(3)}%`;
  const nowVisible = isToday && now >= axis.from && now <= axis.to;

  return (
    <>
      <PageHeader
        title="Live floor"
        description="Planned shifts against what is actually happening — updated in real time."
        actions={
          <>
            {live && isToday ? (
              <Badge tone="accent">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
                  <span className="relative inline-flex size-2 rounded-full bg-current" />
                </span>
                Live
              </Badge>
            ) : null}
            <div className="flex items-center rounded-full border border-line bg-surface">
              <button className="p-2 text-muted hover:text-fg" aria-label="Previous day" onClick={() => setDate((d) => toDateInput(addDays(new Date(`${d}T12:00`), -1)))}>
                <ChevronLeft className="size-4" />
              </button>
              <span className="min-w-32 text-center text-[13px] font-medium">
                {isToday ? 'Today' : new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
              <button className="p-2 text-muted hover:text-fg" aria-label="Next day" onClick={() => setDate((d) => toDateInput(addDays(new Date(`${d}T12:00`), 1)))}>
                <ChevronRight className="size-4" />
              </button>
            </div>
            {!isToday ? (
              <Button variant="secondary" onClick={() => setDate(toDateInput(new Date()))}>
                Today
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Filter by status">
        {(['all', 'working', 'on_break', 'missing', 'scheduled', 'done'] as const).map((s) => {
          const n = s === 'all' ? (floor.data?.rows.length ?? 0) : (counts[s] ?? 0);
          const active = filter === s;
          return (
            <button
              key={s}
              role="radio"
              aria-checked={active}
              onClick={() => setFilter(s)}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-colors',
                active ? 'border-fg bg-fg text-bg' : 'border-line bg-surface text-muted hover:text-fg',
              )}
            >
              {s === 'all' ? 'Everyone' : STATUS[s].label}
              <span className={cn('tabular rounded-full px-1.5 text-xs', active ? 'bg-bg/15' : 'bg-surface-2')}>{n}</span>
            </button>
          );
        })}
      </div>

      <Card className="overflow-hidden">
        {floor.isError ? (
          <ErrorState message={errorMessage(floor.error)} onRetry={() => floor.refetch()} />
        ) : floor.isPending ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={UsersRound} title="Nobody here" message="No employees match this filter for the selected day." />
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              {/* axis */}
              <div className="grid grid-cols-[240px_1fr] border-b border-line bg-surface-2/50">
                <div className="px-4 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase">Employee</div>
                <div className="relative h-9">
                  {Array.from({ length: axis.hours + 1 }, (_, i) => (
                    <span key={i} className="tabular absolute top-2.5 -translate-x-1/2 text-[11px] text-subtle" style={{ left: `${(i / axis.hours) * 100}%` }}>
                      {i % (axis.hours > 14 ? 2 : 1) === 0 && i < axis.hours ? String(new Date(axis.from + i * HOUR).getHours()).padStart(2, '0') : ''}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative">
                {rows.map((r) => {
                  const segs = segmentsOf(r, now);
                  const shift = r.shifts[0];
                  const plannedEnd = shift ? Date.parse(shift.plannedEnd) : undefined;
                  const worked = segs.filter((s) => s.kind === 'work').reduce((m, s) => m + (s.end - s.start), 0) / 60_000;
                  return (
                    <div key={r.user.id} className="grid grid-cols-[240px_1fr] border-b border-line last:border-0 hover:bg-surface-2/40">
                      <div className="flex items-center gap-2.5 px-4 py-3">
                        <Avatar name={r.user.name} src={r.user.avatarUrl} size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold">{r.user.name}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge tone={STATUS[r.status].tone} dot icon={r.status === 'on_break' ? Coffee : undefined}>
                              {STATUS[r.status].label}
                            </Badge>
                            {r.lateMinutes > 0 ? <span className="tabular text-[11px] font-medium text-danger">+{r.lateMinutes}m</span> : null}
                          </div>
                        </div>
                        <span className="tabular text-xs text-muted">{worked ? fmtDuration(worked) : ''}</span>
                      </div>
                      <div className="relative my-2.5 me-4">
                        {/* hour grid */}
                        {Array.from({ length: axis.hours + 1 }, (_, i) => (
                          <span key={i} className="absolute inset-y-0 w-px bg-line/70" style={{ left: `${(i / axis.hours) * 100}%` }} />
                        ))}
                        {/* planned shift */}
                        {r.shifts.map((s) => (
                          <div
                            key={s.id}
                            title={`Planned ${fmtTime(s.plannedStart)}–${fmtTime(s.plannedEnd)}${s.location ? ` · ${s.location}` : ''}`}
                            className="absolute inset-y-0 rounded-md border-[1.5px] border-dashed border-subtle/70 bg-brand-soft/60"
                            style={{ left: pct(Date.parse(s.plannedStart)), width: width(Date.parse(s.plannedStart), Date.parse(s.plannedEnd)) }}
                          />
                        ))}
                        {/* actual */}
                        {segs.map((s, i) => {
                          const overtime = plannedEnd !== undefined && s.kind === 'work' && s.start >= plannedEnd;
                          return (
                            <div
                              key={i}
                              title={`${s.kind === 'work' ? (overtime ? 'Overtime' : 'Worked') : 'Break'} ${fmtTime(new Date(s.start))}–${fmtTime(new Date(s.end))} (${fmtDuration((s.end - s.start) / 60_000)})`}
                              className={cn(
                                'absolute',
                                s.kind === 'work' ? 'inset-y-1.5 rounded-[4px]' : 'inset-y-3 rounded-sm opacity-60',
                                s.kind === 'break' ? 'bg-warning' : overtime ? 'bg-fg' : 'bg-accent',
                              )}
                              style={{ left: pct(s.start), width: width(s.start, s.end) }}
                            />
                          );
                        })}
                        <div className="h-9" />
                      </div>
                    </div>
                  );
                })}
                {nowVisible ? (
                  <div className="pointer-events-none absolute inset-y-0 grid w-full grid-cols-[240px_1fr]">
                    <span />
                    <div className="relative me-4">
                      <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-fg" style={{ left: pct(now) }}>
                        <span className="tabular absolute -top-0.5 left-1/2 -translate-x-1/2 -translate-y-full rounded bg-fg px-1 text-[10px] font-semibold text-bg">
                          {fmtTime(new Date(now))}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-5 border-t border-line px-5 py-3 text-xs text-muted">
          <Legend className="border-[1.5px] border-dashed border-subtle/70 bg-brand-soft/60" label="Planned shift" />
          <Legend className="bg-accent" label="Worked" />
          <Legend className="bg-warning opacity-60" label="Break" />
          <Legend className="bg-fg" label="Overtime" />
          <span className="ms-auto inline-flex items-center gap-1.5">
            <Radio className="size-3.5" /> Hover a bar for exact times
          </span>
        </div>
      </Card>
    </>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn('h-2.5 w-5 rounded-sm', className)} />
      {label}
    </span>
  );
}
