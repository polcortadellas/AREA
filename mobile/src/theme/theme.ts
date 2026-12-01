import { useColorScheme } from 'react-native';

/**
 * Colour tokens for light and dark mode. Every text/background pair used by the
 * components meets WCAG AA (4.5:1 for body text, 3:1 for borders and icons):
 *
 * light  text #0F172A on #FFFFFF 17.9:1 · muted #475569 on #FFFFFF 7.6:1
 *        primary #1D4ED8 on #FFFFFF 6.7:1 · onPrimary #FFFFFF on #1D4ED8 6.7:1
 *        primary #1D4ED8 on #DBEAFE 5.6:1 · danger #B91C1C on #FEE2E2 5.4:1
 *        success #166534 on #DCFCE7 6.3:1 · warning #92400E on #FEF3C7 6.4:1
 * dark   text #F8FAFC on #0B1220 17.9:1 · muted #CBD5E1 on #0B1220 12.6:1
 *        primary #93C5FD on #0B1220 10.4:1 · onPrimary #0B1220 on #93C5FD 10.4:1
 *        danger #FCA5A5 on #3B181C 7.4:1  · success #86EFAC on #143326 9.4:1
 *        warning #FDE68A on #3B2A10 9.8:1
 */
const light = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  cardBorder: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#475569',
  border: '#6B7280',
  primary: '#1D4ED8',
  onPrimary: '#FFFFFF',
  primarySoft: '#DBEAFE',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  success: '#166534',
  successSoft: '#DCFCE7',
  warning: '#92400E',
  warningSoft: '#FEF3C7',
} as const;

const dark: Record<keyof typeof light, string> = {
  background: '#0B1220',
  surface: '#162032',
  surfaceMuted: '#1E293B',
  cardBorder: '#283548',
  text: '#F8FAFC',
  textMuted: '#CBD5E1',
  border: '#94A3B8',
  primary: '#93C5FD',
  onPrimary: '#0B1220',
  primarySoft: '#1E3A5F',
  danger: '#FCA5A5',
  dangerSoft: '#3B181C',
  success: '#86EFAC',
  successSoft: '#143326',
  warning: '#FDE68A',
  warningSoft: '#3B2A10',
};

export type Colors = Record<keyof typeof light, string>;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

/** Android's minimum recommended touch target, in dp. */
export const minTouchTarget = 48;

export const fontSize = {
  body: 16,
  small: 14,
  title: 22,
  heading: 18,
} as const;

export function useTheme() {
  const scheme = useColorScheme();
  const colors: Colors = scheme === 'dark' ? dark : light;
  return { colors, dark: scheme === 'dark' };
}
