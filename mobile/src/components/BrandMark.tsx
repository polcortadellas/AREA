import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { fontFamily, useTheme } from '../theme/theme';

/** The AREA mark: a trigger dot, an arrow and a reaction square. */
export function BrandMark({ size = 32 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Rect width={32} height={32} rx={8} fill={colors.primary} />
      <Circle cx={9} cy={16} r={3.5} fill={colors.onPrimary} />
      <Path
        d="M14.5 12.5 18 16l-3.5 3.5"
        fill="none"
        stroke={colors.onPrimary}
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x={19.5}
        y={12.5}
        width={7}
        height={7}
        rx={1.5}
        fill={colors.onPrimary}
      />
    </Svg>
  );
}

/** Mark plus wordmark; the pair reads as "AREA". */
export function BrandLogo() {
  const { colors } = useTheme();
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="header"
      accessibilityLabel="AREA"
    >
      <BrandMark size={28} />
      <Text style={[styles.word, { color: colors.text }]}>AREA</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  word: { fontSize: 17, fontFamily: fontFamily.semibold, letterSpacing: 1 },
});
