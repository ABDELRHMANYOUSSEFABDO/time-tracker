import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, View } from 'react-native';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui';
import { inlineStart } from '@/ui/rtl';

const KNOB = 52;
const PAD = 4;
const THRESHOLD = 0.82;

/**
 * Deliberate gesture for a consequential action (clock-out): nothing happens
 * by accident in a pocket. Screen-reader users get an "activate" action.
 * Mirrors itself in RTL.
 */
export function SlideToConfirm({ label, onConfirm, loading }: { label: string; onConfirm: () => void; loading?: boolean }) {
  const t = useTheme();
  const s = useStyles();
  const { isRTL } = useI18n();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const max = Math.max(1, width - KNOB - PAD * 2);
  const crossed = useRef(false);
  const dir = isRTL ? -1 : 1;

  const reset = () => Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 7 }).start();

  // The responder is created once; it reads live bounds/callback through this ref.
  const latest = useRef({ max, onConfirm, dir });
  latest.current = { max, onConfirm, dir };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        const { max: m, dir: d } = latest.current;
        const v = Math.min(m, Math.max(0, g.dx * d));
        x.setValue(v);
        const over = v / m > THRESHOLD;
        if (over !== crossed.current) {
          crossed.current = over;
          Haptics.selectionAsync().catch(() => undefined);
        }
      },
      onPanResponderRelease: (_e, g) => {
        const { max: m, dir: d } = latest.current;
        const v = Math.min(m, Math.max(0, g.dx * d));
        crossed.current = false;
        if (v / m > THRESHOLD) {
          Animated.timing(x, { toValue: m, duration: 120, useNativeDriver: false }).start(() => {
            latest.current.onConfirm();
            setTimeout(reset, 600);
          });
        } else reset();
      },
      onPanResponderTerminate: reset,
    }),
  ).current;

  const progress = x.interpolate({ inputRange: [0, max], outputRange: [0, 1], extrapolate: 'clamp' });
  const translate = Animated.multiply(x, dir);

  return (
    <View
      style={s.track}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && onConfirm()}
    >
      <Animated.View style={[s.fill, inlineStart(0, isRTL), { width: Animated.add(x, KNOB + PAD * 2) }]} />
      <Animated.View style={[s.labelWrap, isRTL ? { paddingRight: KNOB, paddingLeft: 0 } : { paddingLeft: KNOB, paddingRight: 0 }, { opacity: progress.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0] }) }]}>
        <Text variant="bodyStrong" style={{ color: t.colors.text }}>
          {label}
        </Text>
        <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={16} color={t.colors.textSubtle} />
        <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={16} color={t.colors.border} style={{ marginStart: -10 }} />
      </Animated.View>
      <Animated.View {...(loading ? {} : responder.panHandlers)} style={[s.knob, inlineStart(PAD, isRTL), { transform: [{ translateX: translate }] }]}>
        {loading ? <ActivityIndicator color={t.colors.onPrimary} /> : <Ionicons name="stop" size={20} color={t.colors.onPrimary} />}
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  track: {
    height: KNOB + PAD * 2,
    borderRadius: (KNOB + PAD * 2) / 2,
    backgroundColor: t.colors.surfaceMuted,
    justifyContent: 'center',
    alignSelf: 'stretch',
    overflow: 'hidden',
  },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: (KNOB + PAD * 2) / 2, backgroundColor: t.colors.dangerMuted },
  labelWrap: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  knob: {
    position: 'absolute',
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: t.colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
