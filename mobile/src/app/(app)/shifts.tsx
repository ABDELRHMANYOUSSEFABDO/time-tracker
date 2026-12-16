import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { errorMessage } from '@/core/api/client';
import type { Shift } from '@/core/api/types';
import { addLocalDays, formatDuration, formatLongDay, formatTime, localDayKey, localWeekKey, startOfLocalDay } from '@/core/time/format';
import { useNow } from '@/features/clock/live';
import { UPCOMING_DAYS, useUpcomingShifts } from '@/features/shifts/api';
import { getLang, useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { ErrorState, Screen, Skeleton, Text } from '@/ui';
import { inlineStart } from '@/ui/rtl';

const HOUR_H = 56;
const MIN_FROM = 7;
const MIN_TO = 20;

export default function ShiftsScreen() {
  const t = useTheme();
  const s = useStyles();
  const { t: tr, lang } = useI18n();
  const query = useUpcomingShifts();
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState(() => localDayKey(new Date()));

  const days = useMemo(() => Array.from({ length: UPCOMING_DAYS }, (_, i) => addLocalDays(startOfLocalDay(), i)), []);
  const byDay = useMemo(() => {
    const m = new Map<string, Shift[]>();
    for (const sh of query.data ?? []) {
      const k = localDayKey(new Date(sh.plannedStart));
      m.set(k, [...(m.get(k) ?? []), sh]);
    }
    return m;
  }, [query.data]);

  const thisWeek = localWeekKey(new Date());
  const week = (query.data ?? []).filter((x) => localWeekKey(new Date(x.plannedStart)) === thisWeek);
  const weekMinutes = week.reduce((m, x) => m + x.durationMinutes, 0);
  const dayShifts = byDay.get(selected) ?? [];
  const selectedDate = days.find((d) => localDayKey(d) === selected) ?? days[0]!;

  const refresh = async () => {
    setRefreshing(true);
    await query.refetch();
    setRefreshing(false);
  };

  return (
    <Screen title={tr('shiftsTitle')} subtitle={tr('nextDays', { days: UPCOMING_DAYS })} scroll={false}>
      <View style={s.summary}>
        <Text variant="label" color="textMuted">
          {tr('shiftsThisWeek')}{' '}
          <Text variant="label" style={{ color: t.colors.text, fontFamily: t.fonts.monoBold }}>
            {week.length}
          </Text>
          {'   ·   '}
          {tr('plannedThisWeek')}{' '}
          <Text variant="label" style={{ color: t.colors.text, fontFamily: t.fonts.monoBold }}>
            {formatDuration(weekMinutes)}
          </Text>
        </Text>
      </View>

      <DayStrip days={days} selected={selected} onSelect={setSelected} hasShift={(k) => byDay.has(k)} lang={lang} />

      {query.isPending ? (
        <View style={{ padding: 20, gap: 12 }}>
          <Skeleton height={20} width={160} />
          <Skeleton height={300} radius={16} />
        </View>
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} retrying={query.isFetching} />
      ) : (
        <ScrollView
          contentContainerStyle={s.dayContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.colors.accent} colors={[t.colors.accent]} />}
        >
          <Text variant="heading" style={{ marginBottom: 12 }}>
            {formatLongDay(selectedDate)}
          </Text>
          {dayShifts.length === 0 ? (
            <View style={s.dayOff}>
              <Ionicons name="sunny-outline" size={26} color={t.colors.accentText} />
              <Text variant="heading">{tr('dayOff')}</Text>
              <Text variant="label" color="textMuted">
                {tr('dayOffBody')}
              </Text>
            </View>
          ) : (
            <DayTimeline date={selectedDate} shifts={dayShifts} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

/** Fantastical-style strip of days; the selected one is filled in ink. */
function DayStrip({
  days,
  selected,
  onSelect,
  hasShift,
  lang,
}: {
  days: Date[];
  selected: string;
  onSelect: (k: string) => void;
  hasShift: (k: string) => boolean;
  lang: string;
}) {
  const t = useTheme();
  const s = useStyles();
  const todayKey = localDayKey(new Date());
  const wd = useMemo(() => new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short' }), [lang]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.stripScroller} contentContainerStyle={s.strip}>
      {days.map((d) => {
        const k = localDayKey(d);
        const active = k === selected;
        const today = k === todayKey;
        return (
          <Pressable
            key={k}
            onPress={() => onSelect(k)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[s.dayPill, active && { backgroundColor: t.colors.primary, borderColor: t.colors.primary }]}
          >
            <Text variant="caption" style={{ color: active ? t.colors.onPrimary : today ? t.colors.accentText : t.colors.textMuted, fontSize: 11 }}>
              {wd.format(d)}
            </Text>
            <Text variant="monoStrong" tabular style={{ fontSize: 18, color: active ? t.colors.onPrimary : t.colors.text }}>
              {d.getDate()}
            </Text>
            <View style={[s.dot, { backgroundColor: hasShift(k) ? (active ? t.colors.accent : t.colors.accent) : 'transparent' }]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Structured-style vertical day: hour grid, shift blocks, a live "now" line. */
function DayTimeline({ date, shifts }: { date: Date; shifts: Shift[] }) {
  const t = useTheme();
  const s = useStyles();
  const { isRTL } = useI18n();
  const now = useNow(60_000);
  const day0 = startOfLocalDay(date).getTime();
  const startH = Math.min(MIN_FROM, ...shifts.map((x) => new Date(x.plannedStart).getHours() - 1));
  const endH = Math.max(MIN_TO, ...shifts.map((x) => Math.min(24, new Date(x.plannedEnd).getHours() + 2)));
  const hours = Math.max(1, endH - startH);
  const top = (ms: number) => ((ms - day0) / 3_600_000 - startH) * HOUR_H;
  const isToday = localDayKey(date) === localDayKey(new Date());
  const nowTop = top(now);

  return (
    <View style={{ height: hours * HOUR_H + 8 }}>
      {Array.from({ length: hours + 1 }, (_, i) => (
        <View key={i} style={[s.hourRow, { top: i * HOUR_H }]}>
          <Text variant="caption" color="textSubtle" style={s.hourLabel}>
            {String((startH + i) % 24).padStart(2, '0')}:00
          </Text>
          <View style={s.hourLine} />
        </View>
      ))}
      {shifts.map((sh) => {
        const y = top(Date.parse(sh.plannedStart));
        const h = Math.max(44, top(Date.parse(sh.plannedEnd)) - y);
        const past = Date.parse(sh.plannedEnd) < now;
        const live = Date.parse(sh.plannedStart) <= now && now <= Date.parse(sh.plannedEnd);
        return (
          <View key={sh.id} style={[s.block, inlineStart(58, isRTL), { top: y, height: h, opacity: past ? 0.55 : 1 }, live && { borderColor: t.colors.accent }]}>
            <View style={s.blockAccent} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="monoStrong" tabular style={{ fontSize: 17 }}>
                {formatTime(sh.plannedStart)} – {formatTime(sh.plannedEnd)}
              </Text>
              <Text variant="label" color="textMuted">
                {formatDuration(sh.durationMinutes)}
              </Text>
              {sh.location ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto' }}>
                  <Ionicons name="location-outline" size={14} color={t.colors.textMuted} />
                  <Text variant="label" color="textMuted" numberOfLines={1}>
                    {sh.location}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      {isToday && nowTop >= 0 && nowTop <= hours * HOUR_H ? (
        <View style={[s.nowRow, { top: nowTop - 5 }]}>
          <View style={[s.nowDot, inlineStart(50, isRTL)]} />
          <View style={[s.nowLine, inlineStart(56, isRTL)]} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  summary: { paddingHorizontal: t.spacing.xl, paddingTop: t.spacing.xs, paddingBottom: t.spacing.md },
  // A horizontal ScrollView grows to fill free height by default — pin it to its content.
  stripScroller: { flexGrow: 0, flexShrink: 0 },
  strip: { paddingHorizontal: t.spacing.xl, gap: 8, paddingBottom: t.spacing.md, alignItems: 'flex-start' },
  dayPill: {
    width: 52,
    paddingVertical: 8,
    borderRadius: 16,
    alignItems: 'center',
    gap: 2,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  dayContent: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.xxxl, paddingTop: t.spacing.sm },
  dayOff: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 48,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: t.colors.border,
  },
  hourRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 10, height: 16, marginTop: -8 },
  hourLabel: { width: 46, fontFamily: t.fonts.mono, fontSize: 11 },
  hourLine: { flex: 1, height: 1, backgroundColor: t.colors.border },
  block: {
    position: 'absolute',
    end: 0,
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: t.colors.accentMuted,
    borderWidth: 1.5,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  blockAccent: { width: 4, borderRadius: 2, backgroundColor: t.colors.accent },
  nowRow: { position: 'absolute', left: 0, right: 0, height: 10 },
  nowDot: { position: 'absolute', top: 0, width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.danger },
  nowLine: { position: 'absolute', top: 4, end: 0, height: 2, backgroundColor: t.colors.danger },
}));
