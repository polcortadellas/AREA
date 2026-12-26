import { useColorScheme } from 'react-native';

/**
 * AREA Design System · Memphis edition · mobile/src/theme/theme.ts
 * Generated from the AREA Design System canvas. Existing keys keep their names;
 * keys marked "new" are additive.
 *
 * Rules: lime (primary) is a fill only, always with onPrimary text. link (blue) for links
 * and selection. Status chips are solid fills with onStatus text. Hard offset shadows only
 * on pressables (RN 0.76+ boxShadow; older: an offset sibling View).
 *
 * WCAG AA, checked for every pair the components use:
 *
 * light
 *   text          #000000 on surface      #F4F4F5  19.11:1
 *   text          #000000 on canvas       #FFFFFF  21.00:1
 *   textMuted     #52525B on surface      #F4F4F5   7.03:1
 *   textMuted     #52525B on canvas       #FFFFFF   7.73:1
 *   borderStrong  #71717A on surface      #F4F4F5   4.40:1
 *   onPrimary     #0F0F10 on primary      #C6F432  14.95:1
 *   accent        #2563EB on surface      #F4F4F5   4.70:1
 *   accent        #2563EB on canvas       #FFFFFF   5.17:1
 *   onStatus      #FFFFFF on success      #047857   5.48:1
 *   onStatus      #FFFFFF on warning      #B45309   5.02:1
 *   onStatus      #FFFFFF on danger       #B91C1C   6.47:1
 *   onStatus      #FFFFFF on info         #2563EB   5.17:1
 *   onStatus      #FFFFFF on skipped      #52525B   7.73:1
 *   onStatus      #FFFFFF on branchFalse  #BE185D   6.04:1
 *   success       #047857 on surface      #F4F4F5   4.99:1
 *   danger        #B91C1C on surface      #F4F4F5   5.89:1
 *   warning       #B45309 on surface      #F4F4F5   4.57:1
 *
 * dark
 *   text          #FAFAFA on surface      #111112  18.08:1
 *   text          #FAFAFA on canvas       #000000  20.12:1
 *   textMuted     #A1A1AA on surface      #111112   7.36:1
 *   textMuted     #A1A1AA on canvas       #000000   8.19:1
 *   borderStrong  #71717A on surface      #111112   3.90:1
 *   onPrimary     #0F0F10 on primary      #C6F432  14.95:1
 *   accent        #60A5FA on surface      #111112   7.42:1
 *   accent        #60A5FA on canvas       #000000   8.26:1
 *   onStatus      #0F0F10 on success      #34D399   9.97:1
 *   onStatus      #0F0F10 on warning      #FBBF24  11.48:1
 *   onStatus      #0F0F10 on danger       #F87171   6.93:1
 *   onStatus      #0F0F10 on info         #60A5FA   7.54:1
 *   onStatus      #0F0F10 on skipped      #A1A1AA   7.48:1
 *   onStatus      #0F0F10 on branchFalse  #F472B6   7.23:1
 *   success       #34D399 on surface      #111112   9.82:1
 *   danger        #F87171 on surface      #111112   6.82:1
 *   warning       #FBBF24 on surface      #111112  11.31:1
 */
const light = {
  background: '#FFFFFF',
  surface: '#F4F4F5',
  surfaceMuted: '#E4E4E7',
  cardBorder: '#D4D4D8',
  text: '#000000',
  textMuted: '#52525B',
  border: '#71717A',
  primary: '#C6F432',
  primaryPressed: '#B4E61A', // new
  onPrimary: '#0F0F10',
  primarySoft: '#F1FCC7',
  primaryEdge: '#000000', // new
  primaryInk: '#4D7C0F', // new
  link: '#2563EB', // new
  linkSoft: '#EBF3FF', // new
  ink: '#000000', // new
  inkStrong: '#000000', // new
  shadow: '#000000', // new
  onStatus: '#FFFFFF', // new
  danger: '#B91C1C',
  success: '#047857',
  warning: '#B45309',
  info: '#2563EB', // new
  skipped: '#52525B', // new
  branchFalse: '#BE185D', // new
} as const;

const dark: Record<keyof typeof light, string> = {
  background: '#000000',
  surface: '#111112',
  surfaceMuted: '#1C1C1F',
  cardBorder: '#2E2E33',
  text: '#FAFAFA',
  textMuted: '#A1A1AA',
  border: '#71717A',
  primary: '#C6F432',
  primaryPressed: '#D6F86A',
  onPrimary: '#0F0F10',
  primarySoft: '#1E2608',
  primaryEdge: '#C6F432',
  primaryInk: '#C6F432',
  link: '#60A5FA',
  linkSoft: '#0E1F3B',
  ink: '#52525B',
  inkStrong: '#FAFAFA',
  shadow: '#52525B',
  onStatus: '#0F0F10',
  danger: '#F87171',
  success: '#34D399',
  warning: '#FBBF24',
  info: '#60A5FA',
  skipped: '#A1A1AA',
  branchFalse: '#F472B6',
};

export type Colors = Record<keyof typeof light, string>;
export const themes: Record<'light' | 'dark', Colors> = { light, dark };

/** Memphis brights: same in both modes, always with #0F0F10 on them. New. */
export const memphis = {
  lime: '#C6F432', // #0F0F10 on it: 14.95:1
  blue: '#60A5FA', // #0F0F10 on it: 7.54:1
  pink: '#FF8FD1', // #0F0F10 on it: 9.22:1
  yellow: '#FFD84D', // #0F0F10 on it: 13.85:1
  orange: '#FF9A5C', // #0F0F10 on it: 9.15:1
  violet: '#B6A1FF', // #0F0F10 on it: 8.70:1
  grey: '#D4D4D8', // #0F0F10 on it: 12.96:1
  ink: '#0F0F10',
  paper: '#FAFAFA',
} as const;

/** One colour per service and per step kind. New. */
export const serviceColor: Record<string, string> = {
  github: memphis.violet,
  discord: memphis.blue,
  email: memphis.pink,
  timer: memphis.yellow,
  google: memphis.yellow,
  spotify: memphis.lime,
  openweather: memphis.blue,
  dummy: memphis.orange,
};
export const kindColor = {
  trigger: memphis.lime,
  condition: memphis.yellow,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;
export const radius = { sm: 6, md: 8, lg: 14, xl: 18, full: 999 } as const;
export const borderWidth = { hairline: 1, card: 2, selected: 3 } as const;
/** Hard offset shadow, in dp. */
export const shadowOffset = { press: 3, card: 4, hero: 6 } as const;

/** Android's minimum recommended touch target, in dp. */
export const minTouchTarget = 48;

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
  display: 'BricolageGrotesque-ExtraBold',
  regular: 'SpaceGrotesk-Regular',
  medium: 'SpaceGrotesk-Medium',
  semibold: 'SpaceGrotesk-SemiBold',
  mono: 'JetBrainsMono-Regular',
} as const;

export function useTheme() {
  const scheme = useColorScheme();
  const colors: Colors = scheme === 'dark' ? dark : light;
  return { colors, dark: scheme === 'dark' };
}
