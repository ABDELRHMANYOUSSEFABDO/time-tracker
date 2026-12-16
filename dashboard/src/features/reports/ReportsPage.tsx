import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { AlarmClock, Download, FileChartColumn, Hourglass, ListChecks, TrendingUp, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton } from '@/components/ui';
import { useEmployees } from '@/features/entries/api';
import { api, errorMessage, keys } from '@/lib/core';
import { addDays, fmtDuration, fmtHours, fmtPeriod, startOfDay, startOfMonth, startOfWeek, toDateInput } from '@/lib/format';
import type { Granularity, ReportSummary } from '@/lib/types';
import { ChartLegend, HoursChart, type PeriodPoint } from './HoursChart';

type Preset = 'this-week' | 'last-week' | 'this-month' | 'last-30' | 'custom';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this-week', label: 'This week' },
  { value: 'last-week', label: 'Last week' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-30', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom' },
];

const GRANULARITIES = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const;

function presetRange(p: Preset): { from: Date; to: Date } {
  const today = startOfDay(new Date());
  switch (p) {
    case 'this-week':
      return { from: startOfWeek(today), to: addDays(startOfWeek(today), 7) };
    case 'last-week':
      return { from: addDays(startOfWeek(today), -7), to: startOfWeek(today) };
    case 'this-month':
      return { from: startOfMonth(today), to: new Date(today.getFullYear(), today.getMonth() + 1, 1) };
    default:
      return { from: addDays(today, -29), to: addDays(today, 1) };
  }
}

export default function ReportsPage() {
  const [preset, setPreset] = useState<Preset>('last-30');
  const [custom, setCustom] = useState(() => ({ from: toDateInput(addDays(new Date(), -13)), to: toDateInput(new Date()) }));
  const [granularity, setGranularity] = useState<Granularity>('week');
  const [userId, setUserId] = useState('');
  const employees = useEmployees();

  const range = useMemo(
    () => (preset === 'custom' ? { from: new Date(`${custom.from}T00:00`), to: addDays(new Date(`${custom.to}T00:00`), 1) } : presetRange(preset)),
    [preset, custom],
  );
  const customInvalid = preset === 'custom' && (!custom.from || !custom.to || custom.from > custom.to);
  const query = { from: range.from.toISOString(), to: range.to.toISOString(), granularity, userId: userId || undefined };

  const report = useQuery({
    queryKey: keys.report(query),
    queryFn: () => api.get<ReportSummary>('/reports/summary', query),
    enabled: !customInvalid,
    placeholderData: keepPreviousData,
  });

  const exportCsv = useMutation({
    mutationFn: () => api.download('/reports/export', query, 'time-report.csv'),
    onSuccess: ({ name, archivedUrl }) =>
      toast.success('Report exported', { description: archivedUrl ? `${name} — a copy was archived to storage.` : name }),
    onError: (e) => toast.error('Export failed', { description: errorMessage(e) }),
  });

  const series: PeriodPoint[] = useMemo(() => {
    const map = new Map<string, PeriodPoint>();
    for (const r of report.data?.rows ?? []) {
      const p = map.get(r.period) ?? { period: r.period, regularMinutes: 0, overtimeMinutes: 0, lateArrivals: 0 };
      p.regularMinutes += r.workedMinutes - r.overtimeMinutes;
      p.overtimeMinutes += r.overtimeMinutes;
      p.lateArrivals += r.lateArrivals;
      map.set(r.period, p);
    }
    return [...map.values()];
  }, [report.data]);

  const t = report.data?.totals;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Hours worked, overtime and late arrivals across your team."
        actions={
          <Button icon={Download} onClick={() => exportCsv.mutate()} loading={exportCsv.isPending} disabled={!report.data || customInvalid}>
            Export CSV
          </Button>
        }
      />

      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Period" htmlFor="r-preset">
            <Select id="r-preset" value={preset} onChange={(e) => setPreset(e.target.value as Preset)} className="w-40">
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          {preset === 'custom' ? (
            <>
              <Field label="From" htmlFor="r-from">
                <Input id="r-from" type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
              </Field>
              <Field label="To" htmlFor="r-to" error={customInvalid ? 'Invalid range' : null}>
                <Input id="r-to" type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} invalid={customInvalid} />
              </Field>
            </>
          ) : null}
          <Field label="Employee" htmlFor="r-user">
            <Select id="r-user" value={userId} onChange={(e) => setUserId(e.target.value)} className="w-52">
              <option value="">Whole team</option>
              {employees.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-muted">Group by</span>
            <Segmented label="Group by" options={GRANULARITIES} value={granularity} onChange={setGranularity} />
          </div>
        </div>
      </Card>

      {report.isError ? (
        <Card>
          <ErrorState message={errorMessage(report.error)} onRetry={() => report.refetch()} />
        </Card>
      ) : (
        <div className={report.isPlaceholderData ? 'space-y-6 opacity-70 transition-opacity' : 'space-y-6'}>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Totals">
            <Stat icon={Hourglass} label="Hours worked" value={t ? fmtHours(t.workedMinutes) : undefined} />
            <Stat icon={TrendingUp} label="Overtime" value={t ? fmtHours(t.overtimeMinutes) : undefined} />
            <Stat icon={AlarmClock} label="Late arrivals" value={t ? String(t.lateArrivals) : undefined} sub={t && t.lateArrivals ? `${fmtDuration(t.lateMinutes)} in total` : undefined} />
            <Stat icon={ListChecks} label="Entries" value={t ? String(t.entries) : undefined} />
          </section>

          <Card>
            <CardHeader title="Hours per period" description={`Grouped by ${granularity}`} actions={<ChartLegend />} />
            <div className="px-3 py-4 sm:px-5">
              {!report.data ? <Skeleton className="h-[260px]" /> : series.length === 0 ? <EmptyState icon={FileChartColumn} title="No recorded time in this range" /> : <HoursChart data={series} granularity={granularity} />}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="By employee" description="Totals for the selected range" />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-b border-line bg-surface-2/60 text-xs font-semibold tracking-wide text-muted uppercase">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-3 py-3 text-right">Entries</th>
                    <th className="px-3 py-3 text-right">Worked</th>
                    <th className="px-3 py-3 text-right">Overtime</th>
                    <th className="px-5 py-3 text-right">Late arrivals</th>
                  </tr>
                </thead>
                <tbody>
                  {!report.data
                    ? [0, 1, 2].map((i) => (
                        <tr key={i}>
                          <td colSpan={5} className="px-5 py-3">
                            <Skeleton className="h-5" />
                          </td>
                        </tr>
                      ))
                    : report.data.employees.map((e) => (
                        <tr key={e.userId} className="border-b border-line last:border-0">
                          <td className="px-5 py-3 font-medium">{e.userName}</td>
                          <td className="tabular px-3 py-3 text-right text-muted">{e.entries}</td>
                          <td className="tabular px-3 py-3 text-right font-semibold">{fmtDuration(e.workedMinutes)}</td>
                          <td className="tabular px-3 py-3 text-right">{e.overtimeMinutes ? <Badge tone="info">+{fmtDuration(e.overtimeMinutes)}</Badge> : <span className="text-subtle">—</span>}</td>
                          <td className="tabular px-5 py-3 text-right">{e.lateArrivals ? <Badge tone="warning">{e.lateArrivals}× · {fmtDuration(e.lateMinutes)}</Badge> : <span className="text-subtle">—</span>}</td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </Card>

          {report.data && report.data.rows.length > 0 ? (
            <details className="group rounded-xl border border-line bg-surface">
              <summary className="cursor-pointer list-none px-5 py-4 text-[15px] font-semibold marker:hidden">
                Period × employee table <span className="ml-1 text-[13px] font-normal text-muted">({report.data.rows.length} rows — same data as the chart)</span>
              </summary>
              <div className="overflow-x-auto border-t border-line">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead className="bg-surface-2/60 text-xs font-semibold tracking-wide text-muted uppercase">
                    <tr>
                      <th className="px-5 py-2.5">Period</th>
                      <th className="px-3 py-2.5">Employee</th>
                      <th className="px-3 py-2.5 text-right">Worked</th>
                      <th className="px-3 py-2.5 text-right">Overtime</th>
                      <th className="px-5 py-2.5 text-right">Late</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.rows.map((r) => (
                      <tr key={`${r.period}|${r.userId}`} className="border-t border-line">
                        <td className="px-5 py-2.5 whitespace-nowrap">{fmtPeriod(r.period, granularity)}</td>
                        <td className="px-3 py-2.5">{r.userName}</td>
                        <td className="tabular px-3 py-2.5 text-right">{fmtDuration(r.workedMinutes)}</td>
                        <td className="tabular px-3 py-2.5 text-right">{fmtDuration(r.overtimeMinutes)}</td>
                        <td className="tabular px-5 py-2.5 text-right">{r.lateArrivals}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </div>
      )}
    </>
  );
}

function Stat({ icon: Icon, label, value, sub }: { icon: LucideIcon; label: string; value?: string; sub?: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
        <Icon className="size-4" />
        {label}
      </div>
      {value === undefined ? <Skeleton className="mt-2 h-8 w-20" /> : <p className="tabular mt-1.5 text-2xl font-bold tracking-tight">{value}</p>}
      {sub ? <p className="mt-0.5 text-xs text-subtle">{sub}</p> : null}
    </Card>
  );
}
