import { memo, useState } from 'react';
import { View } from 'react-native';
import { formatTime } from '@/core/time/format';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui';
import { inlineStart } from '@/ui/rtl';
import type { Segment } from './segments';

const HOUR = 3_600_000;

/**
 * Planned shift (top lane) against what actually happened (bottom lane) on
 * one hour-gridded axis, with a "now" line. Positions use `start` so the
 * axis mirrors correctly in Arabic.
 */
export const DayTimeline = memo(function DayTimeline({
  shift,
  segments,
  now,
  running,
}: {
  shift: { plannedStart: string; plannedEnd: string } | undefined;
  segments: Segment[];
  now: number;
  running: boolean;
}) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr, isRTL } = useI18n();
  const [width, setWidth] = useState(0);

  const ps = shift ? Date.parse(shift.plannedStart) : undefined;
  const pe = shift ? Date.parse(shift.plannedEnd) : undefined;
  const times = [ps, pe, segments[0]?.start, segments.at(-1)?.end, running ? now : undefined].filter((v): v is number => v !== undefined);
  if (times.length === 0) return null;
  const from = Math.floor(Math.min(...times) / HOUR) * HOUR;
  const to = Math.max(from + 4 * HOUR, Math.ceil(Math.max(...times) / HOUR) * HOUR);
  const x = (ms: number) => ((ms - from) / (to - from)) * width;
  const hours = Math.round((to - from) / HOUR);
  const labelEvery = hours > 10 ? 3 : hours > 6 ? 2 : 1;

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityLabel={tr('plannedVsActual')}>
      {width > 0 ? (
        <>
          <View style={s.lanes}>
            {Array.from({ length: hours + 1 }, (_, i) => (
              <View key={i} style={[s.grid, inlineStart((i / hours) * width, isRTL)]} />
            ))}
            <View style={s.lane}>
              {ps !== undefined && pe !== undefined ? <View style={[s.planned, inlineStart(x(ps), isRTL), { width: Math.max(2, x(pe) - x(ps)) }]} /> : null}
            </View>
            <View style={s.lane}>
              {segments.map((seg, i) => (
                <View
                  key={i}
                  style={[
                    seg.kind === 'work' ? s.work : s.break,
                    inlineStart(x(seg.start), isRTL),
                    { width: Math.max(2, x(seg.end) - x(seg.start)) },
                    pe !== undefined && seg.kind === 'work' && seg.start >= pe ? { backgroundColor: t.colors.text } : null,
                  ]}
                />
              ))}
            </View>
            {running && now >= from && now <= to ? <View style={[s.now, inlineStart(x(now) - 1, isRTL)]} /> : null}
          </View>
          <View style={s.axis}>
            {Array.from({ length: hours + 1 }, (_, i) =>
              i % labelEvery === 0 ? (
                <Text key={i} variant="caption" color="textSubtle" style={[s.tick, inlineStart((i / hours) * width - 18, isRTL)]}>
                  {formatTime(new Date(from + i * HOUR)).slice(0, 2)}
                </Text>
              ) : null,
            )}
          </View>
        </>
      ) : (
        <View style={{ height: 70 }} />
      )}
    </View>
  );
});

const useStyles = makeStyles((t) => ({
  lanes: { height: 52, justifyContent: 'space-between', paddingVertical: 4 },
  lane: { height: 18, borderRadius: 5, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' },
  grid: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: t.colors.border },
  planned: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 5,
    backgroundColor: t.colors.primaryMuted,
    borderWidth: 1.5,
    borderColor: t.colors.textSubtle,
    borderStyle: 'dashed',
  },
  work: { position: 'absolute', top: 0, bottom: 0, backgroundColor: t.colors.accent },
  break: { position: 'absolute', top: 5, bottom: 5, backgroundColor: t.colors.warning, opacity: 0.5 },
  now: { position: 'absolute', top: -2, bottom: -2, width: 2, borderRadius: 1, backgroundColor: t.colors.text },
  axis: { height: 16, marginTop: 4 },
  tick: { position: 'absolute', width: 36, textAlign: 'center', fontFamily: t.fonts.mono, fontSize: 11 },
}));
