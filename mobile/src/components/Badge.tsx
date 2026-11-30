import { StyleSheet, Text, View } from 'react-native';

import { fontSize, spacing, useTheme } from '../theme/theme';

export type BadgeTone = 'success' | 'danger' | 'warning' | 'info' | 'muted';

type BadgeProps = {
  label: string;
  tone?: BadgeTone;
  testID?: string;
};

export function Badge({ label, tone = 'muted', testID }: BadgeProps) {
  const { colors } = useTheme();
  const color =
    tone === 'success'
      ? colors.success
      : tone === 'danger'
        ? colors.danger
        : tone === 'warning'
          ? colors.warning
          : tone === 'info'
            ? colors.primary
            : colors.textMuted;

  return (
    <View testID={testID} style={[styles.badge, { borderColor: color }]}>
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  text: { fontSize: fontSize.small, fontWeight: '600' },
});
