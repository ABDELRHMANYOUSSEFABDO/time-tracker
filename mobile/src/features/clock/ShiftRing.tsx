import { memo, useEffect, useRef, type ReactNode } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import type { Segment } from './segments';

interface Props {
  size: number;
  window: { start: number; end: number; planned: boolean };
  segments: Segment[];
  now: number;
  /** Minutes the first clock-in was after the planned start (0 = on time). */
  lateMinutes: number;
  /** Inner ring: break taken vs the break the rules require for this shift. */
  breakGoal: { taken: number; required: number } | null;
  /** Changes on a successful clock-in → plays the "stamp" animation. */
  celebrateKey?: number;
  children: ReactNode;
}

const TAU = Math.PI * 2;

function point(cx: number, cy: number, r: number, deg: number) {
  const a = (deg - 90) * (TAU / 360);
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** SVG arc from a0° to a1° (clockwise, 0° = 12 o'clock). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const sweep = Math.min(359.99, Math.max(0, a1 - a0));
  const s = point(cx, cy, r, a0);
  const e = point(cx, cy, r, a0 + sweep);
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${e.x} ${e.y}`;
}

/**
 * Two concentric "activity" rings.
 *  Outer: the planned shift as a clock face — worked time in signal orange,
 *  breaks as gaps, lateness as a red sliver, overtime as an ink second lap,
 *  and a dot for "now".
 *  Inner: progress towards the break the rules require for this shift.
 */
export const ShiftRing = memo(function ShiftRing({ size, window: w, segments, now, lateMinutes, breakGoal, celebrateKey, children }: Props) {
  const t = useTheme();
  const stroke = Math.max(8, Math.round(size * 0.042));
  const inner = Math.max(6, Math.round(stroke * 0.7));
  const cx = size / 2;
  const cy = size / 2;
  const r = cx - stroke * 1.6;
  const ri = r - stroke / 2 - inner / 2 - 6;
  const span = Math.max(1, w.end - w.start);
  const angle = (ms: number) => Math.min(360, Math.max(0, ((ms - w.start) / span) * 360));

  let overtimeMs = 0;
  for (const s of segments) if (s.kind === 'work' && s.end > w.end) overtimeMs += s.end - Math.max(s.start, w.end);
  const overtimeDeg = Math.min(360, (overtimeMs / span) * 360);
  const goalDeg = breakGoal && breakGoal.required > 0 ? Math.min(360, (breakGoal.taken / breakGoal.required) * 360) : 0;

  const nowVisible = now >= w.start && now <= w.end;
  const nowPt = point(cx, cy, r, angle(now));

  // "Stamp" on clock-in: the face presses in and springs back.
  const stamp = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    stamp.setValue(0.9);
    Animated.spring(stamp, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [celebrateKey, stamp]);

  const start = point(cx, cy, r + stroke * 1.05, 0);
  const startEnd = point(cx, cy, r + stroke * 1.55, 0);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="image">
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {/* shift-start marker */}
        <Path d={`M ${start.x} ${start.y} L ${startEnd.x} ${startEnd.y}`} stroke={t.colors.textSubtle} strokeWidth={2} strokeLinecap="round" />
        {/* outer track */}
        <Circle cx={cx} cy={cy} r={r} stroke={t.colors.surfaceMuted} strokeWidth={stroke} fill="none" />
        {/* late sliver (just outside the track start) */}
        {lateMinutes > 0 ? (
          <Path d={arc(cx, cy, r, 0, angle(w.start + lateMinutes * 60_000))} stroke={t.colors.danger} strokeOpacity={0.22} strokeWidth={stroke} fill="none" />
        ) : null}
        {/* worked time */}
        {segments.map((s, i) => {
          if (s.kind !== 'work' || s.end <= w.start || s.start >= w.end) return null;
          const a0 = angle(s.start);
          const a1 = angle(s.end);
          if (a1 - a0 < 0.4) return null;
          return <Path key={i} d={arc(cx, cy, r, a0, a1)} stroke={t.colors.accent} strokeWidth={stroke} fill="none" />;
        })}
        {/* overtime: an ink second lap, outside */}
        {overtimeDeg > 0.5 ? (
          <Path d={arc(cx, cy, r + stroke * 1.15, 0, overtimeDeg)} stroke={t.colors.text} strokeWidth={stroke * 0.35} strokeLinecap="round" fill="none" />
        ) : null}
        {/* inner: break goal */}
        {breakGoal && breakGoal.required > 0 ? (
          <>
            <Circle cx={cx} cy={cy} r={ri} stroke={t.colors.surfaceMuted} strokeOpacity={0.75} strokeWidth={inner} fill="none" />
            {goalDeg > 0.5 ? (
              <Path d={arc(cx, cy, ri, 0, goalDeg)} stroke={t.colors.warning} strokeWidth={inner} strokeLinecap="round" fill="none" />
            ) : null}
          </>
        ) : null}
      </Svg>
      {nowVisible ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: nowPt.x - stroke * 0.75,
            top: nowPt.y - stroke * 0.75,
            width: stroke * 1.5,
            height: stroke * 1.5,
            borderRadius: stroke,
            backgroundColor: t.colors.surface,
            borderWidth: 2.5,
            borderColor: t.colors.text,
          }}
        />
      ) : null}
      <Animated.View style={{ alignItems: 'center', justifyContent: 'center', transform: [{ scale: stamp }] }}>{children}</Animated.View>
    </View>
  );
});
