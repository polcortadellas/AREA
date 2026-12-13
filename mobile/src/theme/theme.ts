import { useColorScheme } from 'react-native';

/**
 * AREA Design System · mobile/src/theme/theme.ts
 * Generated from the AREA Design System canvas (token map artboard).
 * Existing keys keep their names and meaning (values changed); keys marked
 * "new" are additive, so current screens compile unchanged.
 *
 * WCAG AA, checked for every text/background pair the components use
 * (4.5:1 text and icons, 3:1 for input/switch outlines):
 *
 * light
 *   text           #0D1020 on surface         #FFFFFF  18.88:1
 *   text           #0D1020 on background      #F5F6FA  17.49:1
 *   textMuted      #4F5670 on surface         #FFFFFF   7.25:1
 *   textMuted      #4F5670 on surfaceMuted    #EDEFF5   6.30:1
 *   border         #838BA0 on surface         #FFFFFF   3.41:1  (UI 3:1)
 *   primary        #3346F0 on surface         #FFFFFF   6.41:1
 *   onPrimary      #FFFFFF on primary         #3346F0   6.41:1
 *   onPrimary      #FFFFFF on primaryPressed  #2635CC   8.52:1
 *   primary        #3346F0 on primarySoft     #ECEEFF   5.57:1
 *   success        #08784A on successSoft     #DDF6E8   4.85:1
 *   warning        #975000 on warningSoft     #FFF0D6   5.40:1
 *   info           #06708F on infoSoft        #DCF4FB   4.94:1
 *   danger         #C4222D on dangerSoft      #FFE8E9   4.97:1
 *   onPrimary      #FFFFFF on danger          #C4222D   5.81:1
 *   skipped        #596079 on skippedSoft     #EEF0F5   5.46:1
 *   branchFalse    #B3266A on branchFalseSoft #FDE7F1   5.25:1
 *
 * dark
 *   text           #ECEEF6 on surface         #121521  15.70:1
 *   text           #ECEEF6 on background      #0A0C14  16.85:1
 *   textMuted      #A4ABC2 on surface         #121521   7.95:1
 *   textMuted      #A4ABC2 on surfaceMuted    #1A1E2D   7.24:1
 *   border         #6C7590 on surface         #121521   3.97:1  (UI 3:1)
 *   primary        #8C9BFF on surface         #121521   7.14:1
 *   onPrimary      #0A0C14 on primary         #8C9BFF   7.67:1
 *   onPrimary      #0A0C14 on primaryPressed  #AAB5FF  10.01:1
 *   primary        #8C9BFF on primarySoft     #1D2350   5.86:1
 *   success        #4FDC9B on successSoft     #0D2C1E   8.63:1
 *   warning        #FFBA4A on warningSoft     #2F2210   9.12:1
 *   info           #4ED3F2 on infoSoft        #0B2633   8.90:1
 *   danger         #FF8590 on dangerSoft      #381519   6.99:1
 *   onPrimary      #0A0C14 on danger          #FF8590   8.38:1
 *   skipped        #9CA3B8 on skippedSoft     #1D2130   6.36:1
 *   branchFalse    #F78DC0 on branchFalseSoft #361729   7.26:1
 */
const light = {
  background: '#F5F6FA',
  surface: '#FFFFFF',
  surfaceMuted: '#EDEFF5',
  cardBorder: '#DFE3EC',
  text: '#0D1020',
  textMuted: '#4F5670',
  border: '#838BA0',
  primary: '#3346F0',
  primaryPressed: '#2635CC', // new
  onPrimary: '#FFFFFF',
  primarySoft: '#ECEEFF',
  danger: '#C4222D',
  dangerSoft: '#FFE8E9',
  success: '#08784A',
  successSoft: '#DDF6E8',
  warning: '#975000',
  warningSoft: '#FFF0D6',
  info: '#06708F', // new
  infoSoft: '#DCF4FB', // new
  skipped: '#596079', // new
  skippedSoft: '#EEF0F5', // new
  branchFalse: '#B3266A', // new
  branchFalseSoft: '#FDE7F1', // new
} as const;

const dark: Record<keyof typeof light, string> = {
  background: '#0A0C14',
  surface: '#121521',
  surfaceMuted: '#1A1E2D',
  cardBorder: '#272C3E',
  text: '#ECEEF6',
  textMuted: '#A4ABC2',
  border: '#6C7590',
  primary: '#8C9BFF',
  primaryPressed: '#AAB5FF',
  onPrimary: '#0A0C14',
  primarySoft: '#1D2350',
  danger: '#FF8590',
  dangerSoft: '#381519',
  success: '#4FDC9B',
  successSoft: '#0D2C1E',
  warning: '#FFBA4A',
  warningSoft: '#2F2210',
  info: '#4ED3F2',
  infoSoft: '#0B2633',
  skipped: '#9CA3B8',
  skippedSoft: '#1D2130',
  branchFalse: '#F78DC0',
  branchFalseSoft: '#361729',
};

export type Colors = Record<keyof typeof light, string>;

/** 4-point scale. xxl is new. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

/** Corner radii in dp. New. */
export const radius = { sm: 6, md: 8, lg: 12, xl: 16, full: 999 } as const;

/** Android's minimum recommended touch target, in dp. */
export const minTouchTarget = 48;

/** caption and display are new. */
export const fontSize = {
  caption: 12,
  small: 14,
  body: 16,
  heading: 18,
  title: 22,
  display: 32,
} as const;

/**
 * Bundled as native assets in android/app/src/main/assets/fonts: each name is the
 * .ttf file name. Use these instead of fontWeight, which would fake a bold.
 */
export const fontFamily = {
  regular: 'Geist-Regular',
  medium: 'Geist-Medium',
  semibold: 'Geist-SemiBold',
  mono: 'GeistMono-Regular',
} as const;

export function useTheme() {
  const scheme = useColorScheme();
  const colors: Colors = scheme === 'dark' ? dark : light;
  return { colors, dark: scheme === 'dark' };
}
