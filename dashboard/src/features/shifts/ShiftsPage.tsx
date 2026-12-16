import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Avatar, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from '@/components/ui';
import { useEmployees } from '@/features/entries/api';
import { api, cn, errorMessage, keys } from '@/lib/core';
import { addDays, fmtDayShort, fmtDuration, fmtTime, fromInputs, startOfWeek, toDateInput, toTimeInput } from '@/lib/format';
import type { Profile, Shift } from '@/lib/types';

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });

type Draft = { id?: string; userId: string; date: string; start: string; end: string; location: string };

export default function ShiftsPage() {
  const qc = useQueryClient();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const from = weekStart.toISOString();
  const to = addDays(weekStart, 7).toISOString();

  const employees = useEmployees();
  const shifts = useQuery({
    queryKey: keys.shifts(from, to),
    queryFn: () => api.get<Shift[]>('/shifts', { from, to }),
    placeholderData: (prev) => prev,
  });
  const [draft, setDraft] = useState<Draft | null>(null);

  const staff = (employees.data ?? []).filter((p) => p.role === 'employee');
  const byCell = useMemo(() => {
    const map = new Map<string, Shift[]>();
    for (const s of shifts.data ?? []) {
      const key = `${s.userId}|${toDateInput(new Date(s.plannedStart))}`;
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return map;
  }, [shifts.data]);

  const plannedMinutes = (userId: string) => (shifts.data ?? []).filter((s) => s.userId === userId).reduce((m, s) => m + s.durationMinutes, 0);
  const todayKey = toDateInput(new Date());
  const invalidate = () => qc.invalidateQueries({ queryKey: ['shifts'] });

  return (
    <>
      <PageHeader
        title="Shift planner"
        description="Plan the week. Click an empty slot to add a shift, or a shift to edit or cancel it."
        actions={
          <>
            <div className="flex items-center rounded-lg border border-line bg-surface">
              <button className="p-2 text-muted hover:text-fg" aria-label="Previous week" onClick={() => setWeekStart((w) => addDays(w, -7))}>
                <ChevronLeft className="size-4" />
              </button>
              <span className="tabular min-w-36 text-center text-[13px] font-medium">
                {fmtDayShort(days[0]!)} – {fmtDayShort(days[6]!)}
              </span>
              <button className="p-2 text-muted hover:text-fg" aria-label="Next week" onClick={() => setWeekStart((w) => addDays(w, 7))}>
                <ChevronRight className="size-4" />
              </button>
            </div>
            <Button variant="secondary" onClick={() => setWeekStart(startOfWeek(new Date()))}>
              This week
            </Button>
            <Button icon={Plus} onClick={() => setDraft({ userId: staff[0]?.id ?? '', date: toDateInput(new Date()), start: '09:00', end: '17:00', location: '' })}>
              New shift
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        {shifts.isError || employees.isError ? (
          <ErrorState message={errorMessage(shifts.error ?? employees.error)} onRetry={() => void shifts.refetch()} />
        ) : employees.isPending || shifts.isPending ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : staff.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No employees yet" message="Employees appear here once they create an account in the mobile app." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] table-fixed border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-2/60">
                  <th className="w-56 px-4 py-3 text-left text-xs font-semibold tracking-wide text-muted uppercase">Employee</th>
                  {days.map((d) => {
                    const isToday = toDateInput(d) === todayKey;
                    return (
                      <th key={d.toISOString()} className="px-2 py-3 text-center">
                        <span className={cn('text-xs font-semibold tracking-wide uppercase', isToday ? 'text-accent-text' : 'text-muted')}>{weekday.format(d)}</span>
                        <span className={cn('mx-auto mt-0.5 grid size-7 place-items-center rounded-full text-[13px] font-semibold', isToday && 'bg-accent text-[#1b1916]')}>
                          {d.getDate()}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className={shifts.isPlaceholderData ? 'opacity-60' : undefined}>
                {staff.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={p.name} src={p.avatarUrl} size={30} />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold">{p.name}</p>
                          <p className="tabular text-xs text-subtle">
                            {fmtDuration(plannedMinutes(p.id))} / {p.weeklyTargetHours}h
                          </p>
                        </div>
                      </div>
                    </td>
                    {days.map((d) => {
                      const date = toDateInput(d);
                      const cell = byCell.get(`${p.id}|${date}`) ?? [];
                      return (
                        <td key={date} className={cn('h-[68px] border-l border-line p-1.5 align-top', date === todayKey && 'bg-accent-soft/40')}>
                          <div className="flex h-full flex-col gap-1">
                            {cell.map((s) => (
                              <button
                                key={s.id}
                                onClick={() =>
                                  setDraft({
                                    id: s.id,
                                    userId: s.userId,
                                    date,
                                    start: toTimeInput(new Date(s.plannedStart)),
                                    end: toTimeInput(new Date(s.plannedEnd)),
                                    location: s.location,
                                  })
                                }
                                className="w-full rounded-md border-s-[3px] border-accent bg-accent-soft px-2 py-1 text-start transition hover:brightness-95"
                                aria-label={`Edit shift ${p.name} ${fmtTime(s.plannedStart)} to ${fmtTime(s.plannedEnd)}`}
                              >
                                <p className="tabular text-xs font-semibold text-accent-text">
                                  {fmtTime(s.plannedStart)}–{fmtTime(s.plannedEnd)}
                                </p>
                                {s.location ? <p className="truncate text-[11px] text-muted">{s.location}</p> : null}
                              </button>
                            ))}
                            {cell.length === 0 ? (
                              <button
                                onClick={() => setDraft({ userId: p.id, date, start: '09:00', end: '17:00', location: '' })}
                                className="group grid h-full w-full place-items-center rounded-md border border-dashed border-transparent text-subtle hover:border-line hover:bg-surface-2"
                                aria-label={`Add shift for ${p.name} on ${fmtDayShort(d)}`}
                              >
                                <Plus className="size-4 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ShiftDialog key={draft ? (draft.id ?? `${draft.userId}|${draft.date}`) : 'closed'} draft={draft} employees={staff} onClose={() => setDraft(null)} onSaved={invalidate} />
    </>
  );
}

function ShiftDialog({ draft, employees, onClose, onSaved }: { draft: Draft | null; employees: Profile[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = form ?? draft;

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const start = fromInputs(d.date, d.start);
      let end = fromInputs(d.date, d.end);
      if (end <= start) end = addDays(end, 1); // overnight shift
      const body = { plannedStart: start.toISOString(), plannedEnd: end.toISOString(), location: d.location.trim() };
      return d.id ? api.patch<Shift>(`/shifts/${d.id}`, body) : api.post<Shift>('/shifts', { ...body, userId: d.userId });
    },
    onSuccess: (_s, d) => {
      toast.success(d.id ? 'Shift updated' : 'Shift created');
      onSaved();
      close();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.patch<Shift>(`/shifts/${id}`, { status: 'cancelled' }),
    onSuccess: () => {
      toast.success('Shift cancelled');
      onSaved();
      close();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  function close() {
    setForm(null);
    setError(null);
    onClose();
  }

  if (!current) return null;
  const set = (patch: Partial<Draft>) => setForm({ ...current, ...patch });

  function submit() {
    if (!current) return;
    if (!current.userId) return setError('Choose an employee');
    if (!current.date || !current.start || !current.end) return setError('Date, start and end are required');
    if (current.start === current.end) return setError('Start and end cannot be the same');
    setError(null);
    save.mutate(current);
  }

  return (
    <Dialog
      open={Boolean(draft)}
      onClose={close}
      title={current.id ? 'Edit shift' : 'New shift'}
      description={current.end <= current.start ? 'Ends the next day (overnight shift).' : undefined}
      footer={
        <>
          {current.id ? (
            <Button variant="danger" className="mr-auto" loading={cancel.isPending} onClick={() => cancel.mutate(current.id!)}>
              Cancel shift
            </Button>
          ) : null}
          <Button variant="secondary" onClick={close}>
            Close
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            {current.id ? 'Save changes' : 'Create shift'}
          </Button>
        </>
      }
    >
      {error ? (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger">
          {error}
        </div>
      ) : null}
      <Field label="Employee" htmlFor="s-user">
        <Select id="s-user" value={current.userId} disabled={Boolean(current.id)} onChange={(e) => set({ userId: e.target.value })}>
          {employees.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Date" htmlFor="s-date">
        <Input id="s-date" type="date" value={current.date} onChange={(e) => set({ date: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Start" htmlFor="s-start">
          <Input id="s-start" type="time" value={current.start} onChange={(e) => set({ start: e.target.value })} />
        </Field>
        <Field label="End" htmlFor="s-end">
          <Input id="s-end" type="time" value={current.end} onChange={(e) => set({ end: e.target.value })} />
        </Field>
      </div>
      <Field label="Location" htmlFor="s-loc" hint="Optional">
        <div className="relative">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <Input id="s-loc" value={current.location} maxLength={120} placeholder="e.g. Cairo HQ · Floor 3" onChange={(e) => set({ location: e.target.value })} className="pl-9" />
        </div>
      </Field>
    </Dialog>
  );
}
