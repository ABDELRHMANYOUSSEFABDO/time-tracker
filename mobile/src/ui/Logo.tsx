import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';

/** Brand mark: an ink tile with a signal-orange shift ring and a clock hand. */
export function Logo({ size = 44 }: { size?: number }) {
  const t = useTheme();
  const tile = t.scheme === 'dark' ? '#F2EDE4' : '#1B1916';
  const hand = t.scheme === 'dark' ? '#1B1916' : '#FFFDF8';
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Time Tracker">
      <Path d="M18 0h28a18 18 0 0 1 18 18v28a18 18 0 0 1-18 18H18A18 18 0 0 1 0 46V18A18 18 0 0 1 18 0z" fill={tile} />
      <Circle cx={32} cy={32} r={17} stroke={t.colors.accent} strokeOpacity={0.28} strokeWidth={6} fill="none" />
      <Path d="M32 15a17 17 0 1 1-16.2 22.2" stroke={t.colors.accent} strokeWidth={6} strokeLinecap="round" fill="none" />
      <Path d="M32 23v9.5l6 3.5" stroke={hand} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
