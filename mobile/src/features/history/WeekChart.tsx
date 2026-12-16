import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { formatDuration } from '@/core/time/format';
import { getLang, useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Card, Text } from '@/ui';

export interface DayTotal {
  date: Date;
  workedMinutes: number;
  isToday: boolean;
}

const CHART_H = 120;

/**
 * Screen Time–style weekly summary: big total, target, and one bar per day
 * with a dashed daily-target line. Time above the target is drawn in ink —
 * the same "overtime" language as the clock ring.
 */
export const WeekChart = memo(function WeekChart({
  title,
  days,
  weeklyTargetHours,
  canPrev,
  canNext,
  onPrev,
  onNext,
}: {
  title: string;
  days: DayTotal[];
  weeklyTargetHours: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr, isRTL } = useI18n();
  const total = days.reduce((m, d) => m + d.workedMinutes, 0);
  const dailyTarget = (weeklyTargetHours * 60) / 5;
  const workedDays = days.filter((d) => d.workedMinutes > 0).length;
  const max = Math.max(dailyTarget * 1.3, ...days.map((d) => d.workedMinutes));
  const y = (m: number) => (m / max) * CHART_H;
  const weekday = new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'narrow' });
  const pct = Math.min(1, total / Math.max(1, weeklyTargetHours * 60));

  return (
    <Card style={s.card}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text variant="overline" color="textMuted">
            {title}
          </Text>
          <Text variant="monoStrong" tabular style={s.total}>
            {formatDuration(total)}
          </Text>
          <Text variant="caption" color="textMuted">
            {tr('ofTarget', { hours: `${weeklyTargetHours}${tr('h')}` })}
            {workedDays ? ` · ${tr('avgPerDay', { duration: formatDuration(total / workedDays) })}` : ''}
          </Text>
        </View>
        <View style={s.nav}>
          <Pressable onPress={onPrev} disabled={!canPrev} hitSlop={8} style={[s.navBtn, !canPrev && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="Previous week">
            <Ionicons name={isRTL ? 'chevron-forward' : 'chevron-back'} size={18} color={t.colors.text} />
          </Pressable>
          <Pressable onPress={onNext} disabled={!canNext} hitSlop={8} style={[s.navBtn, !canNext && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="Next week">
            <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={t.colors.text} />
          </Pressable>
        </View>
      </View>

      {/* progress towards the weekly target */}
      <View style={s.progress}>
        <View style={[s.progressFill, { width: `${pct * 100}%` }]} />
      </View>

      <View style={s.chart} accessibilityRole="image" accessibilityLabel={`${formatDuration(total)} ${tr('ofTarget', { hours: `${weeklyTargetHours}${tr('h')}` })}`}>
        <View style={[s.target, { bottom: y(dailyTarget) + 22 }]} />
        {days.map((d) => {
          const regular = Math.min(d.workedMinutes, dailyTarget);
          const over = Math.max(0, d.workedMinutes - dailyTarget);
          return (
            <View key={d.date.toISOString()} style={s.col}>
              <View style={s.barArea}>
                {d.workedMinutes > 0 ? (
                  <View style={[s.bar, { height: Math.max(4, y(d.workedMinutes)) }]}>
                    {over > 0 ? <View style={{ height: y(over), backgroundColor: t.colors.text }} /> : null}
                    <View style={{ height: y(regular), backgroundColor: d.isToday ? t.colors.accent : t.colors.accent, opacity: d.isToday ? 1 : 0.8 }} />
                  </View>
                ) : (
                  <View style={s.emptyBar} />
                )}
              </View>
              <Text variant="caption" color={d.isToday ? 'accentText' : 'textSubtle'} style={[s.dayLabel, d.isToday && { fontFamily: t.fonts.semibold }]}>
                {weekday.format(d.date)}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
});

const useStyles = makeStyles((t) => ({
  card: { gap: t.spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start' },
  total: { fontSize: 34, lineHeight: 40, letterSpacing: -1, marginVertical: 2 },
  nav: { flexDirection: 'row', gap: 6 },
  navBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  progress: { height: 4, borderRadius: 2, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: t.colors.accent },
  chart: { flexDirection: 'row', height: CHART_H + 22, marginTop: t.spacing.xs },
  target: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: t.colors.textSubtle },
  col: { flex: 1, alignItems: 'center' },
  barArea: { height: CHART_H, justifyContent: 'flex-end', width: '100%', alignItems: 'center' },
  bar: { width: '52%', maxWidth: 26, borderTopLeftRadius: 6, borderTopRightRadius: 6, overflow: 'hidden' },
  emptyBar: { width: '52%', maxWidth: 26, height: 4, borderRadius: 2, backgroundColor: t.colors.surfaceMuted },
  dayLabel: { marginTop: 6, height: 16 },
}));
