import { Check, CheckCheck, ChevronLeft, ChevronRight, ClipboardCheck, Coffee, Keyboard, Pencil } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, Textarea, type Tone } from '@/components/ui';
import { errorMessage } from '@/lib/core';
import { addDays, fmtDay, fmtDuration, fmtTime, toDateInput, toDateTimeInput } from '@/lib/format';
import type { Entry, EntryStatus } from '@/lib/types';
import { useApprove, useBulkApprove, useCorrect, useEmployees, useEntries } from './api';
import { cn } from '@/lib/core';

const STATUS: Record<EntryStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  corrected: { label: 'Corrected', tone: 'info' },
};
const PAGE_SIZE = 20;

export default function EntriesPage() {
  const [params, setParams] = useSearchParams();
  const userId = params.get('userId') ?? '';
  const status = (params.get('status') ?? '') as EntryStatus | '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const page = Number(params.get('page') ?? 1);

  const employees = useEmployees();
  const entries = useEntries({
    userId: userId || undefined,
    status,
    from: from ? new Date(`${from}T00:00`).toISOString() : undefined,
    to: to ? addDays(new Date(`${to}T00:00`), 1).toISOString() : undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const approve = useApprove();
  const bulk = useBulkApprove();
  const [editing, setEditing] = useState<Entry | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState(-1);
  const [help, setHelp] = useState(false);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const items = entries.data?.items ?? [];
  const selectable = items.filter((e) => e.clockOut && e.status !== 'approved');
  const allSelected = selectable.length > 0 && selectable.every((e) => selected.has(e.id));

  // Selection & focus belong to the visible page.
  useEffect(() => {
    setSelected(new Set());
    setFocus(-1);
  }, [userId, status, from, to, page]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const approveSelected = useCallback(() => {
    if (selected.size === 0) return;
    bulk.mutate([...selected], { onSuccess: () => setSelected(new Set()) });
  }, [bulk, selected]);

  // Keyboard-first review: j/k move, x select, a approve, c correct, ⇧A approve selected.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement;
      if (editing || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const current = items[focus];
      const move = (d: number) => {
        ev.preventDefault();
        const next = Math.max(0, Math.min(items.length - 1, focus + d));
        setFocus(next);
        rowRefs.current[next]?.scrollIntoView({ block: 'nearest' });
      };
      if (ev.key === 'j' || ev.key === 'ArrowDown') move(1);
      else if (ev.key === 'k' || ev.key === 'ArrowUp') move(-1);
      else if (ev.key === 'x' && current?.clockOut && current.status !== 'approved') toggle(current.id);
      else if (ev.key === 'A' && ev.shiftKey) approveSelected();
      else if (ev.key === 'a' && current?.clockOut && current.status !== 'approved') approve.mutate(current.id);
      else if (ev.key === 'c' && current) setEditing(current);
      else if (ev.key === '?') setHelp((h) => !h);
      else if (ev.key === 'Escape') setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, focus, editing, toggle, approveSelected, approve]);

  const setFilter = (key: string, value: string) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'page') next.delete('page');
      return next;
    });

  const rangeInvalid = Boolean(from && to && from > to);

  return (
    <>
      <PageHeader
        title="Time entries"
        description="Review recorded time, correct mistakes and approve entries."
        actions={
          <Button variant="ghost" icon={Keyboard} onClick={() => setHelp(true)} aria-keyshortcuts="?">
            Shortcuts
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto] lg:items-end">
          <Field label="Employee" htmlFor="f-employee">
            <Select id="f-employee" value={userId} onChange={(e) => setFilter('userId', e.target.value)}>
              <option value="">All employees</option>
              {employees.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="f-status">
            <Select id="f-status" value={status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Any status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="corrected">Corrected</option>
            </Select>
          </Field>
          <Field label="From" htmlFor="f-from">
            <Input id="f-from" type="date" value={from} max={to || undefined} onChange={(e) => setFilter('from', e.target.value)} />
          </Field>
          <Field label="To" htmlFor="f-to" error={rangeInvalid ? '“To” is before “From”' : null}>
            <Input id="f-to" type="date" value={to} min={from || undefined} onChange={(e) => setFilter('to', e.target.value)} invalid={rangeInvalid} />
          </Field>
          <Button variant="ghost" onClick={() => setParams({})} disabled={!userId && !status && !from && !to}>
            Clear
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {selected.size > 0 ? (
          <div className="flex items-center gap-3 border-b border-line bg-fg px-5 py-2.5 text-bg">
            <span className="tabular text-[13px] font-semibold">{selected.size} selected</span>
            <Button size="sm" variant="secondary" icon={CheckCheck} loading={bulk.isPending} onClick={approveSelected} className="border-transparent">
              Approve selected
            </Button>
            <button className="text-[13px] opacity-70 hover:opacity-100" onClick={() => setSelected(new Set())}>
              Clear
            </button>
            <span className="ms-auto hidden text-xs opacity-60 sm:block">⇧A approve · Esc clear</span>
          </div>
        ) : null}
        {entries.isError ? (
          <ErrorState message={errorMessage(entries.error)} onRetry={() => entries.refetch()} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left">
              <thead className="border-b border-line bg-surface-2/60 text-xs font-semibold tracking-wide text-muted uppercase">
                <tr>
                  <th className="w-10 ps-5 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all approvable entries on this page"
                      className="size-4 accent-[var(--accent)]"
                      checked={allSelected}
                      disabled={selectable.length === 0}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((e) => e.id)))}
                    />
                  </th>
                  <th className="px-3 py-3">Employee</th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">In – Out</th>
                  <th className="px-3 py-3 text-right">Worked</th>
                  <th className="px-3 py-3 text-right">Break</th>
                  <th className="px-3 py-3">Flags</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-5 py-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className={entries.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
                {entries.isPending
                  ? Array.from({ length: 8 }, (_, i) => (
                      <tr key={i} className="border-b border-line last:border-0">
                        {Array.from({ length: 9 }, (__, j) => (
                          <td key={j} className="px-4 py-4">
                            <Skeleton className="h-4" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : entries.data.items.map((e, i) => (
                      <tr
                        key={e.id}
                        ref={(el) => {
                          rowRefs.current[i] = el;
                        }}
                        onClick={() => setFocus(i)}
                        aria-selected={selected.has(e.id)}
                        className={cn(
                          'border-b border-line transition-colors last:border-0 hover:bg-surface-2/50',
                          selected.has(e.id) && 'bg-accent-soft/40',
                          focus === i && 'shadow-[inset_3px_0_0_var(--accent)] bg-surface-2/60',
                        )}
                      >
                        <td className="ps-5 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select entry of ${e.userName}`}
                            className="size-4 accent-[var(--accent)]"
                            checked={selected.has(e.id)}
                            disabled={!e.clockOut || e.status === 'approved'}
                            onChange={() => toggle(e.id)}
                          />
                        </td>
                        <td className="px-3 py-3 font-medium">{e.userName}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-muted">{fmtDay(e.clockIn)}</td>
                        <td className="tabular px-3 py-3 whitespace-nowrap">
                          {fmtTime(e.clockIn)} – {e.clockOut ? fmtTime(e.clockOut) : <Badge tone="success" dot>Running</Badge>}
                          {e.shift ? (
                            <div className="text-xs text-subtle">
                              Planned {fmtTime(e.shift.plannedStart)}–{fmtTime(e.shift.plannedEnd)}
                            </div>
                          ) : null}
                        </td>
                        <td className="tabular px-3 py-3 text-right font-semibold">{e.clockOut ? fmtDuration(e.workedMinutes) : '—'}</td>
                        <td className="tabular px-3 py-3 text-right text-muted">{e.clockOut ? fmtDuration(e.breakMinutes) : '—'}</td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            {e.lateMinutes > 0 ? <Badge tone="warning">{e.lateMinutes}m late</Badge> : null}
                            {e.overtimeMinutes > 0 ? <Badge tone="info">+{fmtDuration(e.overtimeMinutes)} OT</Badge> : null}
                            {e.breakCompliant === false ? (
                              <Badge tone="danger" icon={Coffee}>
                                Short break
                              </Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge tone={STATUS[e.status].tone} dot>
                            {STATUS[e.status].label}
                          </Badge>
                          {e.correctionNote ? (
                            <p className="mt-1 max-w-[180px] truncate text-xs text-subtle" title={e.correctionNote}>
                              {e.correctionNote}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(e)} aria-label={`Correct entry of ${e.userName}`}>
                              Correct
                            </Button>
                            {e.status !== 'approved' && e.clockOut ? (
                              <Button size="sm" variant="success" icon={Check} onClick={() => approve.mutate(e.id)} aria-label={`Approve entry of ${e.userName}`}>
                                Approve
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
            {entries.data && entries.data.items.length === 0 ? (
              <EmptyState icon={ClipboardCheck} title="No entries match these filters" message="Try a different employee, status or date range." />
            ) : null}
          </div>
        )}
        {entries.data && (page > 1 || entries.data.hasMore) ? (
          <div className="flex items-center justify-between border-t border-line px-5 py-3">
            <p className="text-[13px] text-muted">Page {page}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" icon={ChevronLeft} disabled={page <= 1} onClick={() => setFilter('page', String(page - 1))}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={!entries.data.hasMore} onClick={() => setFilter('page', String(page + 1))}>
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <CorrectDialog entry={editing} onClose={() => setEditing(null)} />
      <Dialog open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" description="Review a day's entries without touching the mouse.">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-[13px]">
          {[
            ['J / ↓', 'Next entry'],
            ['K / ↑', 'Previous entry'],
            ['X', 'Select / unselect'],
            ['A', 'Approve entry'],
            ['⇧ A', 'Approve all selected'],
            ['C', 'Correct entry'],
            ['Esc', 'Clear selection'],
            ['?', 'Show this help'],
          ].map(([k, label]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="tabular rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs font-semibold">{k}</kbd>
              </dt>
              <dd className="text-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </>
  );
}

function CorrectDialog({ entry, onClose }: { entry: Entry | null; onClose: () => void }) {
  const correct = useCorrect();
  const [clockIn, setClockIn] = useState('');
  const [clockOut, setClockOut] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lastId, setLastId] = useState<string | null>(null);

  // Reset the form whenever a different entry is opened.
  if (entry && entry.id !== lastId) {
    setLastId(entry.id);
    setClockIn(toDateTimeInput(new Date(entry.clockIn)));
    setClockOut(entry.clockOut ? toDateTimeInput(new Date(entry.clockOut)) : '');
    setNote('');
    setErrors({});
    correct.reset();
  }

  function submit() {
    const e: Record<string, string> = {};
    const ci = new Date(clockIn);
    const co = new Date(clockOut);
    if (!clockIn || Number.isNaN(ci.getTime())) e.clockIn = 'Enter a valid clock-in time';
    if (!clockOut || Number.isNaN(co.getTime())) e.clockOut = 'Enter a valid clock-out time';
    else if (co <= ci) e.clockOut = 'Clock-out must be after clock-in';
    else if (co.getTime() > Date.now() + 60_000) e.clockOut = 'Clock-out cannot be in the future';
    if (note.trim().length < 3) e.note = 'Explain the correction (min. 3 characters)';
    setErrors(e);
    if (Object.keys(e).length || !entry) return;
    correct.mutate(
      { id: entry.id, clockIn: ci.toISOString(), clockOut: co.toISOString(), note: note.trim() },
      { onSuccess: () => { setLastId(null); onClose(); } },
    );
  }

  return (
    <Dialog
      open={Boolean(entry)}
      onClose={() => { setLastId(null); onClose(); }}
      title="Correct time entry"
      description={entry ? `${entry.userName} · ${fmtDay(entry.clockIn)}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={() => { setLastId(null); onClose(); }}>
            Cancel
          </Button>
          <Button onClick={submit} loading={correct.isPending}>
            Save correction
          </Button>
        </>
      }
    >
      {correct.isError ? (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger">
          {errorMessage(correct.error)}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Clock in" htmlFor="c-in" error={errors.clockIn}>
          <Input id="c-in" type="datetime-local" value={clockIn} onChange={(e) => setClockIn(e.target.value)} invalid={!!errors.clockIn} />
        </Field>
        <Field label="Clock out" htmlFor="c-out" error={errors.clockOut}>
          <Input id="c-out" type="datetime-local" value={clockOut} max={toDateInput(new Date()) + 'T23:59'} onChange={(e) => setClockOut(e.target.value)} invalid={!!errors.clockOut} />
        </Field>
      </div>
      <Field label="Reason for correction" htmlFor="c-note" error={errors.note} hint="Required — stored with the entry and visible to the employee.">
        <Textarea id="c-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Forgot to clock out — confirmed with the gate log" maxLength={500} invalid={!!errors.note} />
      </Field>
    </Dialog>
  );
}
