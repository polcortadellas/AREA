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
  const palette =
    tone === 'success'
      ? { fg: colors.success, bg: colors.successSoft }
      : tone === 'danger'
        ? { fg: colors.danger, bg: colors.dangerSoft }
        : tone === 'warning'
          ? { fg: colors.warning, bg: colors.warningSoft }
          : tone === 'info'
            ? { fg: colors.primary, bg: colors.primarySoft }
            : { fg: colors.textMuted, bg: colors.surfaceMuted };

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
