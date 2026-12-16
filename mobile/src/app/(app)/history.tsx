import { memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, View } from 'react-native';
import { errorMessage } from '@/core/api/client';
import type { EnrichedEntry } from '@/core/api/types';
import { addLocalDays, formatDay, formatDuration, formatTime, localDayKey, localWeekKey, startOfLocalDay } from '@/core/time/format';
import { useAuth } from '@/features/auth/AuthProvider';
import { useHistory } from '@/features/history/api';
import { EntrySheet, STATUS } from '@/features/history/EntrySheet';
import { WeekChart, type DayTotal } from '@/features/history/WeekChart';
import { getLang, useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Card, EmptyState, ErrorState, Screen, Skeleton, Text, useToneColors } from '@/ui';

const MAX_WEEKS_BACK = 12;

const mondayOf = (d: Date) => {
  const [y, m, day] = localWeekKey(d).split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, day);
};

interface Section {
  key: string;
  title: string;
  total: number;
  data: EnrichedEntry[];
}

export default function HistoryScreen() {
  const t = useTheme();
  const s = useStyles();
  const { user } = useAuth();
  const { t: tr, lang } = useI18n();
  const query = useHistory();
  const [refreshing, setRefreshing] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selected, setSelected] = useState<EnrichedEntry | null>(null);

  const entries = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const thisMonday = mondayOf(new Date());
  const weekStart = addLocalDays(thisMonday, -7 * weekOffset);
  const oldest = entries.at(-1);

  // Load older pages when the chart navigates past what we have.
  useEffect(() => {
    if (oldest && Date.parse(oldest.clockIn) > weekStart.getTime() && query.hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  }, [weekOffset, oldest, query]);

  const days: DayTotal[] = useMemo(() => {
    const todayKey = localDayKey(new Date());
    const totals = new Map<string, number>();
    for (const e of entries) {
      const k = localDayKey(new Date(e.clockIn));
      totals.set(k, (totals.get(k) ?? 0) + (e.workedMinutes ?? 0));
    }
    return Array.from({ length: 7 }, (_, i) => {
      const date = addLocalDays(weekStart, i);
      const key = localDayKey(date);
      return { date, workedMinutes: totals.get(key) ?? 0, isToday: key === todayKey };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, weekStart.getTime()]);

  const sections: Section[] = useMemo(() => {
    const map = new Map<string, Section>();
    const thisKey = localDayKey(thisMonday);
    const lastKey = localDayKey(addLocalDays(thisMonday, -7));
    for (const e of entries) {
      const key = localWeekKey(new Date(e.clockIn));
      let sec = map.get(key);
      if (!sec) {
        const [y, m, d] = key.split('-').map(Number) as [number, number, number];
        sec = {
          key,
          title: key === thisKey ? tr('thisWeek') : key === lastKey ? tr('lastWeek') : tr('weekOf', { date: formatDay(new Date(y, m - 1, d)) }),
          total: 0,
          data: [],
        };
        map.set(key, sec);
      }
      sec.data.push(e);
      sec.total += e.workedMinutes ?? 0;
    }
    return [...map.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, lang]);

  const refresh = async () => {
    setRefreshing(true);
    await query.refetch();
    setRefreshing(false);
  };

  const chartTitle =
    weekOffset === 0 ? tr('thisWeek') : weekOffset === 1 ? tr('lastWeek') : tr('weekOf', { date: formatDay(weekStart) });
  const canPrev = weekOffset < MAX_WEEKS_BACK && (query.hasNextPage || (!!oldest && Date.parse(oldest.clockIn) < weekStart.getTime()));

  return (
    <Screen title={tr('historyTitle')} subtitle={tr('yourRecordedTime')} scroll={false}>
      {query.isPending ? (
        <View style={s.list}>
          <Card style={{ gap: 12 }}>
            <Skeleton width={90} height={12} />
            <Skeleton width={150} height={34} />
            <Skeleton height={120} radius={10} />
          </Card>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 14, paddingVertical: 14 }}>
              <Skeleton width={40} height={40} radius={12} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton width={140} height={14} />
                <Skeleton width={90} height={12} />
              </View>
            </View>
          ))}
        </View>
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} retrying={query.isFetching} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(e) => e.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[s.list, sections.length === 0 && { flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <WeekChart
              title={chartTitle}
              days={days}
              weeklyTargetHours={user?.weeklyTargetHours ?? 40}
              canPrev={!!canPrev}
              canNext={weekOffset > 0}
              onPrev={() => setWeekOffset((w) => w + 1)}
              onNext={() => setWeekOffset((w) => Math.max(0, w - 1))}
            />
          }
          renderSectionHeader={({ section }) => (
            <View style={s.sectionHeader}>
              <Text variant="overline" color="textMuted">
                {section.title}
              </Text>
              <Text variant="mono" color="textMuted" tabular style={{ fontSize: 13 }}>
                {formatDuration(section.total)}
              </Text>
            </View>
          )}
          renderItem={({ item, index, section }) => {
            const prev = section.data[index - 1];
            const sameDay = prev && localDayKey(new Date(prev.clockIn)) === localDayKey(new Date(item.clockIn));
            return <EntryRow entry={item} showDate={!sameDay} last={index === section.data.length - 1} onPress={() => setSelected(item)} />;
          }}
          renderSectionFooter={() => <View style={{ height: 4 }} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={{ marginTop: 16 }} color={t.colors.accent} /> : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.colors.accent} colors={[t.colors.accent]} />}
          initialNumToRender={12}
          ListEmptyComponent={<EmptyState icon="hourglass-outline" title={tr('noTimeYet')} message={tr('noTimeYetBody')} />}
        />
      )}
      <EntrySheet entry={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}

/** Revolut-style row: date block · times + flags · duration + status dot. */
const EntryRow = memo(function EntryRow({ entry, showDate, last, onPress }: { entry: EnrichedEntry; showDate: boolean; last: boolean; onPress: () => void }) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr } = useI18n();
  const status = STATUS[entry.status];
  const tone = useToneColors(status.tone);
  const d = new Date(entry.clockIn);
  const weekday = new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short' }).format(d);
  const isToday = localDayKey(d) === localDayKey(startOfLocalDay());

  const flags: { text: string; color: string }[] = [];
  if (entry.breakMinutes) flags.push({ text: `${tr('breakGoal')} ${formatDuration(entry.breakMinutes)}`, color: t.colors.textMuted });
  if (entry.lateMinutes) flags.push({ text: tr('minutesLate', { minutes: entry.lateMinutes }), color: t.colors.danger });
  if (entry.overtimeMinutes) flags.push({ text: `+${formatDuration(entry.overtimeMinutes)}`, color: t.colors.text });
  if (entry.breakCompliant === false) flags.push({ text: tr('shortBreak'), color: t.colors.danger });

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <View style={s.dateCol}>
        {showDate ? (
          <View style={[s.dateBlock, isToday && { backgroundColor: t.colors.accentMuted }]}>
            <Text variant="monoStrong" tabular style={{ fontSize: 17, lineHeight: 20, color: isToday ? t.colors.accentText : t.colors.text }}>
              {d.getDate()}
            </Text>
            <Text variant="caption" style={{ fontSize: 10, lineHeight: 12, color: isToday ? t.colors.accentText : t.colors.textMuted }}>
              {weekday}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={[s.body, !last && s.divider]}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="mono" tabular>
            {formatTime(entry.clockIn)} → {entry.clockOut ? formatTime(entry.clockOut) : tr('now')}
          </Text>
          {flags.length ? (
            <Text variant="caption" numberOfLines={1}>
              {flags.map((f, i) => (
                <Text key={i} variant="caption" style={{ color: f.color }}>
                  {i ? '  ·  ' : ''}
                  {f.text}
                </Text>
              ))}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text variant="monoStrong" tabular>
            {entry.clockOut ? formatDuration(entry.workedMinutes ?? 0) : '—'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.fg }} />
            <Text variant="caption" style={{ color: tone.fg, fontSize: 11 }}>
              {tr(status.label)}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
});

const useStyles = makeStyles((t) => ({
  list: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.xxxl, paddingTop: t.spacing.md },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: t.spacing.xxl, paddingBottom: t.spacing.xs },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: t.spacing.md },
  dateCol: { width: 44, paddingTop: 12 },
  dateBlock: { width: 44, height: 44, borderRadius: 12, backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingVertical: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: t.colors.border },
}));
