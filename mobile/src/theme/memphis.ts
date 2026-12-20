import type { ViewStyle } from 'react-native';

import { shadowOffset } from './theme';

/**
 * A hard offset shadow (never blurred), only on things you can press.
 * Uses the `boxShadow` style prop (RN 0.76+, New Architecture): `elevation`
 * can't draw a hard offset.
 */
export function hardShadow(
  color: string,
  offset: number = shadowOffset.press,
): ViewStyle {
  return { boxShadow: `${offset}px ${offset}px 0px ${color}` };
}

/** Pressed: the element sinks 2dp into its shadow, which disappears. */
export const pressedStyle: ViewStyle = {
  transform: [{ translateX: 2 }, { translateY: 2 }],
  boxShadow: 'none',
};
