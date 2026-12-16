/**
 * Design tokens — every colour, size and font in the app comes from here.
 *
 * Identity: "punch clock". Warm paper surfaces, ink for actions, one signal
 * orange for anything live. Numbers and times are set in a monospace face so
 * they read like a time clock and never jitter while ticking.
 */

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  /** Ink — primary actions. */
  primary: string;
  primaryPressed: string;
  primaryMuted: string;
  onPrimary: string;
  /** Signal orange — live state, progress, active tab. */
  accent: string;
  accentMuted: string;
  /** Orange dark enough for small text (WCAG AA on surface). */
  accentText: string;
  onAccent: string;
  success: string;
  successMuted: string;
  warning: string;
  warningMuted: string;
  danger: string;
  dangerMuted: string;
  info: string;
  infoMuted: string;
  skeleton: string;
  overlay: string;
}

const light: ThemeColors = {
  background: '#F3F0E8',
  surface: '#FFFDF8',
  surfaceMuted: '#ECE7DC',
  border: '#E2DACB',
  text: '#1B1916',
  textMuted: '#655E53',
  textSubtle: '#9A9285',
  primary: '#1B1916',
  primaryPressed: '#000000',
  primaryMuted: '#E7E1D5',
  onPrimary: '#FFFDF8',
  accent: '#FF5B1F',
  accentMuted: '#FFE5D8',
  accentText: '#C2410C',
  onAccent: '#1B1916',
  success: '#17804F',
  successMuted: '#DCF1E4',
  warning: '#A86410',
  warningMuted: '#FAEDD3',
  danger: '#D1291B',
  dangerMuted: '#FBE3E0',
  info: '#1F63A8',
  infoMuted: '#E0EBF7',
  skeleton: '#E6DFD2',
  overlay: 'rgba(27,25,22,0.5)',
};

const dark: ThemeColors = {
  background: '#0E0D0B',
  surface: '#181613',
  surfaceMuted: '#221F1B',
  border: '#2E2A25',
  text: '#F2EDE4',
  textMuted: '#A69E91',
  textSubtle: '#6E675D',
  primary: '#F2EDE4',
  primaryPressed: '#FFFFFF',
  primaryMuted: '#2A2621',
  onPrimary: '#0E0D0B',
  accent: '#FF6B33',
  accentMuted: '#3A1D10',
  accentText: '#FF8A5C',
  onAccent: '#0E0D0B',
  success: '#4ADE80',
  successMuted: '#10261A',
  warning: '#F5B83D',
  warningMuted: '#2D230C',
  danger: '#F87171',
  dangerMuted: '#331517',
  info: '#6CA8F0',
  infoMuted: '#0F1F33',
  skeleton: '#25221E',
  overlay: 'rgba(0,0,0,0.6)',
};

export const palettes = { light, dark } as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 20, xl: 26, pill: 999 } as const;

const latinFonts = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
  mono: 'GeistMono_500Medium',
  monoBold: 'GeistMono_600SemiBold',
  monoLight: 'GeistMono_300Light',
};

const arabicFonts: typeof latinFonts = {
  display: 'IBMPlexSansArabic_700Bold',
  displayHeavy: 'IBMPlexSansArabic_700Bold',
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
  // Digits stay monospace in both languages.
  mono: 'GeistMono_500Medium',
  monoBold: 'GeistMono_600SemiBold',
  monoLight: 'GeistMono_300Light',
};

export type Fonts = typeof latinFonts;

function makeTypography(f: Fonts, arabic: boolean) {
  // Negative tracking breaks Arabic letter joining; Arabic also needs taller lines.
  const track = (v: number) => (arabic ? 0 : v);
  const lh = (v: number) => (arabic ? Math.round(v * 1.18) : v);
  return {
    display: { fontFamily: f.monoBold, fontSize: 46, lineHeight: 52, letterSpacing: -1.5 },
    title: { fontFamily: f.display, fontSize: 26, lineHeight: lh(31), letterSpacing: track(-0.6) },
    heading: { fontFamily: f.semibold, fontSize: 17, lineHeight: lh(22), letterSpacing: track(-0.2) },
    body: { fontFamily: f.regular, fontSize: 15, lineHeight: lh(21) },
    bodyStrong: { fontFamily: f.semibold, fontSize: 15, lineHeight: lh(21) },
    label: { fontFamily: f.medium, fontSize: 13, lineHeight: lh(18) },
    caption: { fontFamily: f.regular, fontSize: 12, lineHeight: lh(16) },
    overline: {
      fontFamily: arabic ? f.semibold : f.monoBold,
      fontSize: arabic ? 12 : 11,
      lineHeight: lh(14),
      letterSpacing: track(1),
      textTransform: 'uppercase' as const,
    },
    timer: { fontFamily: f.monoLight, fontSize: 46, lineHeight: 54, letterSpacing: -2 },
    mono: { fontFamily: f.mono, fontSize: 15, lineHeight: 20 },
    monoStrong: { fontFamily: f.monoBold, fontSize: 15, lineHeight: 20 },
  };
}

export type Typography = ReturnType<typeof makeTypography>;
export type TypographyVariant = keyof Typography;

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: Typography;
  fonts: Fonts;
}

export const makeTheme = (scheme: 'light' | 'dark', arabic = false): Theme => {
  const fonts = arabic ? arabicFonts : latinFonts;
  return { scheme, colors: palettes[scheme], spacing, radius, typography: makeTypography(fonts, arabic), fonts };
};
