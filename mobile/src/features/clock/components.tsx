import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import type { BreakRule, TimeEntry } from '@/core/api/types';
import { formatDuration, formatStopwatch, formatTime } from '@/core/time/format';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Badge, Button, Card, CardHeader, Divider, Skeleton, Text } from '@/ui';
import type { TodayData } from './api';
import { DayTimeline } from './DayTimeline';
import { liveTotals, useNow } from './live';
import { shiftWindow, toSegments } from './segments';
import { ShiftRing } from './ShiftRing';
import { SlideToConfirm } from './SlideToConfirm';

const GRACE_MIN = 5;

/** Ring + timer + controls. The rings redraw every 15 s; only the digits tick every second. */
export function ClockHero({
  today,
  celebrateKey,
  clockInLoading,
  clockOutLoading,
  breakLoading,
  onClockIn,
  onClockOut,
  onToggleBreak,
}: {
  today: TodayData;
  celebrateKey: number;
  clockInLoading: boolean;
  clockOutLoading: boolean;
  breakLoading: boolean;
  onClockIn: () => void;
  onClockOut: () => void;
  onToggleBreak: () => void;
}) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr } = useI18n();
  const { width } = useWindowDimensions();
  const size = Math.min(272, width - 40 - 48);
  const now = useNow(15_000) + today.skewMs;
  const open = today.openEntry;
  const onBreak = open?.live.onBreak ?? false;
  const shift = today.shifts[0];

  const segments = useMemo(() => toSegments(today.entries, now), [today.entries, now]);
  const win = useMemo(() => shiftWindow(shift, segments, now), [shift, segments, now]);
  const firstStart = segments[0]?.start;
  const late = shift && firstStart ? Math.round((firstStart - win.start) / 60_000) : 0;
  const lateMinutes = late > GRACE_MIN ? late : 0;

  const workedMin = segments.filter((x) => x.kind === 'work').reduce((m, x) => m + (x.end - x.start), 0) / 60_000;
  const breakMin = segments.filter((x) => x.kind === 'break').reduce((m, x) => m + (x.end - x.start), 0) / 60_000;
  const plannedMin = (win.end - win.start) / 60_000;
  const overtimeMin = segments.filter((x) => x.kind === 'work' && x.end > win.end).reduce((m, x) => m + (x.end - Math.max(x.start, win.end)), 0) / 60_000;
  const required = requiredBreak(Math.max(plannedMin - 30, workedMin), today.breakRules);

  return (
    <Card style={s.hero}>
      <ShiftRing
        size={size}
        window={win}
        segments={segments}
        now={now}
        lateMinutes={lateMinutes}
        breakGoal={required ? { taken: breakMin, required } : null}
        celebrateKey={celebrateKey}
      >
        {open ? (
          <RingTimer today={today} />
        ) : (
          <View style={{ alignItems: 'center' }}>
            <Text variant="overline" color="textSubtle">
              {today.entries.some((e) => e.clockOut) ? tr('clockedOutLabel') : tr('notClockedIn')}
            </Text>
            <Text tabular variant="timer" color="textSubtle" style={{ marginVertical: 2 }}>
              {formatStopwatch(workedMin * 60_000)}
            </Text>
            <Text variant="caption" color="textMuted">
              {shift ? tr('shiftRange', { start: formatTime(shift.plannedStart), end: formatTime(shift.plannedEnd) }) : tr('noShiftShort')}
            </Text>
          </View>
        )}
      </ShiftRing>

      <View style={s.stats}>
        <Stat color={t.colors.accent} label={tr('legendWorked')} value={formatDuration(workedMin)} />
        <View style={s.statDivider} />
        <Stat
          color={t.colors.warning}
          label={tr('breakGoal')}
          value={required ? `${Math.floor(breakMin)}/${required}${tr('m')}` : formatDuration(breakMin)}
        />
        <View style={s.statDivider} />
        {overtimeMin >= 1 ? (
          <Stat color={t.colors.text} label={tr('legendOvertime')} value={`+${formatDuration(overtimeMin)}`} />
        ) : lateMinutes > 0 ? (
          <Stat color={t.colors.danger} label={tr('legendLate')} value={`${lateMinutes}${tr('m')}`} />
        ) : (
          <Stat color={t.colors.textSubtle} label={tr('remainingShort')} value={formatDuration(Math.max(0, plannedMin - workedMin - breakMin))} />
        )}
      </View>

      {open ? (
        <View style={s.controls}>
          <BreakToggle onBreak={onBreak} loading={breakLoading} onPress={onToggleBreak} />
          <SlideToConfirm label={tr('slideToClockOut')} onConfirm={onClockOut} loading={clockOutLoading} />
        </View>
      ) : (
        <View style={s.controls}>
          <Button label={tr('clockIn')} icon="finger-print" variant="accent" loading={clockInLoading} onPress={onClockIn} />
        </View>
      )}
    </Card>
  );
}

function requiredBreak(workedMinutes: number, rules: BreakRule[]): number {
  let required = 0;
  for (const r of [...rules].sort((a, b) => a.minWorkMinutes - b.minWorkMinutes)) {
    if (workedMinutes > r.minWorkMinutes) required = r.requiredBreakMinutes;
  }
  return required;
}

function Stat({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
      </View>
      <Text variant="monoStrong" tabular style={{ fontSize: 16 }}>
        {value}
      </Text>
    </View>
  );
}

/** The only per-second renderer on the screen. */
function RingTimer({ today }: { today: TodayData }) {
  const now = useNow(1000) + today.skewMs;
  const { t: tr } = useI18n();
  const t = useTheme();
  const open = today.openEntry!;
  const onBreak = open.live.onBreak;
  const live = liveTotals(open.clockIn, open.breaks, now);
  const closedMs = today.entries.filter((e) => e.clockOut && e.id !== open.id).reduce((m, e) => m + (e.workedMinutes ?? 0) * 60_000, 0);

  return (
    <View style={{ alignItems: 'center' }} accessibilityRole="timer" accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: onBreak ? t.colors.warning : t.colors.accent }} />
        <Text variant="overline" color={onBreak ? 'warning' : 'accentText'}>
          {onBreak ? tr('onBreak') : tr('working')}
        </Text>
      </View>
      <Text tabular variant="timer" style={{ marginVertical: 2 }}>
        {formatStopwatch(onBreak ? live.runningBreakMs : closedMs + live.workedMs)}
      </Text>
      <Text variant="caption" color="textMuted">
        {onBreak ? tr('totalToday', { duration: formatDuration((closedMs + live.workedMs) / 60_000) }) : tr('since', { time: formatTime(open.clockIn) })}
      </Text>
    </View>
  );
}

export function BreakToggle({ onBreak, loading, onPress }: { onBreak: boolean; loading: boolean; onPress: () => void }) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr } = useI18n();
  const fg = onBreak ? t.colors.warning : t.colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={onBreak ? tr('endBreak') : tr('startBreak')}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        s.breakBtn,
        { backgroundColor: onBreak ? t.colors.warningMuted : t.colors.surface, borderColor: onBreak ? t.colors.warning : t.colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Ionicons name={onBreak ? 'play' : 'cafe-outline'} size={18} color={fg} />}
      <Text variant="bodyStrong" style={{ color: fg }}>
        {onBreak ? tr('endBreak') : tr('startBreak')}
      </Text>
    </Pressable>
  );
}

/** Planned vs actual: numbers side by side + both lanes on one time axis. */
export const PlannedVsActual = memo(function PlannedVsActual({ today }: { today: TodayData }) {
  const s = useStyles();
  const { t: tr } = useI18n();
  const shift = today.shifts[0];
  const now = useNow(30_000) + today.skewMs;
  const open = today.openEntry;
  const segments = useMemo(() => toSegments(today.entries, now), [today.entries, now]);
  const firstIn = today.entries[0]?.clockIn;
  const lastOut = open ? null : (today.entries.at(-1)?.clockOut ?? null);
  const worked =
    today.entries.filter((e) => e.clockOut).reduce((m, e) => m + (e.workedMinutes ?? 0), 0) +
    (open ? liveTotals(open.clockIn, open.breaks, now).workedMs / 60_000 : 0);
  const planned = shift?.durationMinutes ?? 0;
  const overtime = Math.max(0, worked - planned);
  const late = shift && firstIn ? Math.round((Date.parse(firstIn) - Date.parse(shift.plannedStart)) / 60_000) : 0;

  return (
    <Card>
      <CardHeader
        title={tr('plannedVsActual')}
        right={
          late > GRACE_MIN ? (
            <Badge tone="danger" label={tr('minLate', { minutes: late })} icon="alert-circle" />
          ) : overtime > 0 && planned ? (
            <Badge tone="primary" label={tr('overtimePlus', { duration: formatDuration(overtime) })} />
          ) : null
        }
      />
      {shift ? (
        <View style={s.compare}>
          <View style={s.col}>
            <Text variant="overline" color="textMuted">
              {tr('planned')}
            </Text>
            <Text variant="monoStrong" tabular style={s.colValue}>
              {formatTime(shift.plannedStart)}–{formatTime(shift.plannedEnd)}
            </Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {formatDuration(planned)}
              {shift.location ? ` · ${shift.location}` : ''}
            </Text>
          </View>
          <View style={s.vr} />
          <View style={s.col}>
            <Text variant="overline" color="textMuted">
              {tr('actual')}
            </Text>
            <Text variant="monoStrong" tabular style={s.colValue}>
              {firstIn ? `${formatTime(firstIn)}–${lastOut ? formatTime(lastOut) : open ? tr('now') : '—'}` : tr('notStarted')}
            </Text>
            <Text variant="caption" color="textMuted">
              {formatDuration(worked)} {tr('worked')}
            </Text>
          </View>
        </View>
      ) : (
        <View style={[s.noShift, { marginBottom: segments.length ? 12 : 0 }]}>
          <Ionicons name="calendar-clear-outline" size={18} color={useTheme().colors.textSubtle} />
          <Text variant="label" color="textMuted" style={{ flex: 1 }}>
            {tr('noShiftToday')}
          </Text>
        </View>
      )}
      {shift || segments.length ? <DayTimeline shift={shift} segments={segments} now={now} running={!!open} /> : null}
      {shift ? (
        <Text variant="caption" color="textMuted" style={{ marginTop: 8 }}>
          {overtime > 0 ? tr('beyondShift', { duration: formatDuration(overtime) }) : tr('remaining', { duration: formatDuration(Math.max(0, planned - worked)) })}
        </Text>
      ) : null}
    </Card>
  );
});

export const SessionsCard = memo(function SessionsCard({ entries }: { entries: TimeEntry[] }) {
  const s = useStyles();
  const { t: tr } = useI18n();
  if (entries.length === 0) return null;
  return (
    <Card>
      <CardHeader title={tr('todaysSessions')} subtitle={entries.length === 1 ? tr('session') : tr('sessions', { count: entries.length })} />
      <View style={{ gap: 10 }}>
        {entries.map((e, i) => (
          <View key={e.id}>
            {i > 0 ? <Divider /> : null}
            <View style={[s.session, i > 0 && { paddingTop: 10 }]}>
              <View style={{ flex: 1 }}>
                <Text variant="monoStrong" tabular>
                  {formatTime(e.clockIn)} → {e.clockOut ? formatTime(e.clockOut) : tr('now')}
                </Text>
                <Text variant="caption" color="textMuted">
                  {e.breaks.length === 1 ? tr('oneBreak') : tr('breaks', { count: e.breaks.length })}
                  {e.breakMinutes ? ` · ${formatDuration(e.breakMinutes)}` : ''}
                </Text>
              </View>
              {e.clockOut ? (
                <Text variant="monoStrong" tabular>
                  {formatDuration(e.workedMinutes ?? 0)}
                </Text>
              ) : (
                <Badge tone="accent" label={tr('running')} dot />
              )}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
});

export const BreakRulesCard = memo(function BreakRulesCard({ rules }: { rules: BreakRule[] }) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr } = useI18n();
  if (rules.length === 0) return null;
  return (
    <Card style={{ backgroundColor: t.colors.surfaceMuted, borderColor: 'transparent' }}>
      <View style={s.rulesHead}>
        <Ionicons name="cafe-outline" size={18} color={t.colors.text} />
        <Text variant="bodyStrong">{tr('breakRules')}</Text>
      </View>
      {rules.map((r) => (
        <Text key={r.minWorkMinutes} variant="label" color="textMuted" style={{ marginTop: 4 }}>
          • {tr('breakRuleLine', { hours: formatDuration(r.minWorkMinutes), minutes: r.requiredBreakMinutes })}
        </Text>
      ))}
    </Card>
  );
});

export function ClockSkeleton() {
  const s = useStyles();
  return (
    <View style={{ gap: 16 }}>
      <Card style={s.heroSkeleton}>
        <Skeleton width={240} height={240} radius={120} />
        <Skeleton width={180} height={12} />
        <Skeleton height={60} radius={30} />
      </Card>
      <Card style={{ gap: 12 }}>
        <Skeleton width={140} height={16} />
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Skeleton width="45%" height={40} />
          <Skeleton width="45%" height={40} />
        </View>
        <Skeleton height={52} radius={6} />
      </Card>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  hero: { alignItems: 'center', paddingVertical: t.spacing.xxl, paddingHorizontal: t.spacing.xl, gap: t.spacing.lg },
  stats: { flexDirection: 'row', alignSelf: 'stretch', alignItems: 'center' },
  statDivider: { width: 1, height: 28, backgroundColor: t.colors.border },
  controls: { alignSelf: 'stretch', gap: t.spacing.sm + 2 },
  breakBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25, borderWidth: 1.5, alignSelf: 'stretch' },
  compare: { flexDirection: 'row', gap: t.spacing.lg, marginBottom: t.spacing.lg },
  col: { flex: 1, gap: 2 },
  colValue: { marginVertical: 2, fontSize: 16 },
  vr: { width: 1, backgroundColor: t.colors.border },
  noShift: { flexDirection: 'row', gap: t.spacing.md, alignItems: 'flex-start' },
  session: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md },
  rulesHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  heroSkeleton: { alignItems: 'center', gap: 14, paddingVertical: t.spacing.xxl },
}));
