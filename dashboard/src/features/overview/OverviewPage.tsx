import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, Check, Coffee, Hourglass, TrendingUp, UsersRound, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { useApprove, useEntries } from '@/features/entries/api';
import { api, cn, errorMessage, keys, supabase } from '@/lib/core';
import { fmtDay, fmtDuration, fmtTime } from '@/lib/format';
import type { Overview } from '@/lib/types';
import { useAuth } from '@/features/auth/AuthProvider';

/** Supabase Realtime: any change to time_entries refreshes the live data. */
function useLiveEntries() {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel('time-entries-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_entries' }, () => {
        // Coalesce bursts (clock-out + break end) into one refetch.
        clearTimeout(timer);
        timer = setTimeout(() => {
          void qc.invalidateQueries({ queryKey: keys.overview });
          void qc.invalidateQueries({ queryKey: ['entries'] });
        }, 300);
      })
      .subscribe((status) => setLive(status === 'SUBSCRIBED'));
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [qc]);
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

export default function OverviewPage() {
  const { profile } = useAuth();
  const live = useLiveEntries();
  const overview = useQuery({
    queryKey: keys.overview,
    queryFn: () => api.get<Overview>('/reports/overview'),
    refetchInterval: live ? false : 30_000, // poll only when Realtime is unavailable
  });

  return (
    <>
      <PageHeader
        title={`Welcome back${profile ? `, ${profile.name.split(' ')[0]}` : ''}`}
        description={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      />
      {overview.isError ? (
        <Card>
          <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
        </Card>
      ) : (
        <div className="space-y-6">
          <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={UsersRound} label="Clocked in now" value={overview.data ? String(overview.data.clockedIn.length) : undefined} tone="success" />
            <Kpi icon={Hourglass} label="Hours this week" value={overview.data ? fmtDuration(overview.data.hoursThisWeekMinutes) : undefined} tone="brand" />
            <Kpi icon={TrendingUp} label="Overtime this week" value={overview.data ? fmtDuration(overview.data.overtimeThisWeekMinutes) : undefined} tone="info" />
            <Kpi icon={AlarmClock} label="Late arrivals today" value={overview.data ? String(overview.data.lateArrivalsToday) : undefined} tone="warning" />
          </section>
          <div className="grid items-start gap-6 xl:grid-cols-[1.25fr_1fr]">
            <ClockedInBoard overview={overview.data} live={live} />
            <PendingApprovals count={overview.data?.pendingApprovals} />
          </div>
        </div>
      )}
    </>
  );
}

const kpiTones = {
  success: 'bg-success-soft text-success',
  brand: 'bg-accent-soft text-accent-text',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
};

function Kpi({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value?: string; tone: keyof typeof kpiTones }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <span className={cn('grid size-9 place-items-center rounded-lg', kpiTones[tone])}>
          <Icon className="size-[18px]" />
        </span>
      </div>
      {value === undefined ? <Skeleton className="mt-2 h-8 w-24" /> : <p className="tabular mt-1 text-3xl font-bold tracking-tight">{value}</p>}
    </Card>
  );
}

function ClockedInBoard({ overview, live }: { overview?: Overview; live: boolean }) {
  const now = useTick(30_000);
  return (
    <Card>
      <CardHeader
        title="Who's clocked in"
        description={
          <>
            Updates the moment someone clocks in, takes a break or leaves.{' '}
            <Link to="/floor" className="font-medium text-accent-text hover:underline">
              Open live floor →
            </Link>
          </>
        }
        actions={
          live ? (
            <Badge tone="success">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-current" />
              </span>
              Live
            </Badge>
          ) : (
            <Badge tone="neutral">Auto-refresh</Badge>
          )
        }
      />
      {!overview ? (
        <div className="divide-y divide-line">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-5 py-3.5">
              <Skeleton className="size-9 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : overview.clockedIn.length === 0 ? (
        <EmptyState icon={UsersRound} title="Nobody is clocked in" message="Employees appear here as soon as they clock in on the app." />
      ) : (
        <ul className="divide-y divide-line">
          {overview.clockedIn.map((p) => {
            const onBreak = Boolean(p.breakStartedAt);
            const mins = (now - Date.parse(p.clockIn)) / 60_000;
            return (
              <li key={p.entryId} className="flex items-center gap-3 px-5 py-3.5">
                <div className="relative">
                  <Avatar name={p.userName} src={p.avatarUrl} size={36} />
                  <span className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface', onBreak ? 'bg-warning' : 'bg-success')} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.userName}</p>
                  <p className="text-[13px] text-muted">
                    Since {fmtTime(p.clockIn)}
                    {p.shiftEnd ? ` · shift ends ${fmtTime(p.shiftEnd)}` : ' · no planned shift'}
                  </p>
                </div>
                {onBreak ? (
                  <Badge tone="warning" icon={Coffee}>
                    Break · {fmtDuration((now - Date.parse(p.breakStartedAt!)) / 60_000)}
                  </Badge>
                ) : (
                  <span className="tabular text-[13px] font-semibold">{fmtDuration(mins)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function PendingApprovals({ count }: { count?: number }) {
  const entries = useEntries({ status: 'pending', page: 1, pageSize: 6 });
  const approve = useApprove();
  const items = entries.data?.items.filter((e) => e.clockOut) ?? [];
  return (
    <Card>
      <CardHeader
        title="Waiting for approval"
        description={count === undefined ? ' ' : `${count} ${count === 1 ? 'entry' : 'entries'} pending`}
        actions={
          <Link to="/entries?status=pending" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">
            View all <ArrowRight className="size-3.5" />
          </Link>
        }
      />
      {entries.isPending ? (
        <div className="space-y-3 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Check} title="All caught up" message="There are no closed entries waiting for review." />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{e.userName}</p>
                <p className="tabular text-[13px] text-muted">
                  {fmtDay(e.clockIn)} · {fmtTime(e.clockIn)}–{fmtTime(e.clockOut!)} · {fmtDuration(e.workedMinutes)}
                </p>
              </div>
              {e.lateMinutes > 0 ? <Badge tone="warning">{e.lateMinutes}m late</Badge> : null}
              <Button size="sm" variant="success" icon={Check} onClick={() => approve.mutate(e.id)} disabled={approve.isPending && approve.variables === e.id}>
                Approve
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
