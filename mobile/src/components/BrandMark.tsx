import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { fontFamily, memphis, useTheme } from '../theme/theme';

/**
 * The AREA mark: a black tile with a lime trigger dot, a white chevron and a
 * blue reaction square tilted 14°. The same in both themes.
 */
export function BrandMark({ size = 32 }: { size?: number }) {
  const { colors, dark } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Rect
        x={0.75}
        y={0.75}
        width={30.5}
        height={30.5}
        rx={8}
        fill={memphis.ink}
        stroke={dark ? colors.ink : memphis.ink}
        strokeWidth={1.5}
      />
      <Circle cx={9} cy={16} r={4} fill={memphis.lime} />
      <Path
        d="M14.6 12.6 18 16l-3.4 3.4"
        fill="none"
        stroke={memphis.paper}
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x={19.5}
        y={12.5}
        width={7}
        height={7}
        rx={1}
        fill={memphis.blue}
        transform="rotate(14 23 16)"
      />
    </Svg>
  );
}

/** Mark plus wordmark; the pair reads as "AREA". */
export function BrandLogo() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="header"
      accessibilityLabel={t('appName')}
    >
      <BrandMark size={28} />
      <Text style={[styles.word, { color: colors.text }]}>{t('appName')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  word: { fontSize: 20, fontFamily: fontFamily.display },
});
