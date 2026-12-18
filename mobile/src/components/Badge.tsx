import { StyleSheet, Text, View } from 'react-native';

import { fontFamily, fontSize, spacing, useTheme } from '../theme/theme';

export type BadgeTone = 'success' | 'danger' | 'warning' | 'info' | 'muted';

type BadgeProps = {
  label: string;
  tone?: BadgeTone;
  testID?: string;
};

export function Badge({ label, tone = 'muted', testID }: BadgeProps) {
  const { colors } = useTheme();
  // Solid fills with onStatus text, like the status badges.
  const palette =
    tone === 'success'
      ? { fg: colors.onStatus, bg: colors.success }
      : tone === 'danger'
        ? { fg: colors.onStatus, bg: colors.danger }
        : tone === 'warning'
          ? { fg: colors.onStatus, bg: colors.warning }
          : tone === 'info'
            ? { fg: colors.onStatus, bg: colors.info }
            : { fg: colors.text, bg: colors.surfaceMuted };

  return (
    <View
      testID={testID}
      style={[styles.badge, { backgroundColor: palette.bg }]}
    >
      <Text style={[styles.text, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
  },
  text: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
});
