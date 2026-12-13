import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import {
  fontFamily,
  fontSize,
  minTouchTarget,
  spacing,
  useTheme,
} from '../theme/theme';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  tone?: 'primary' | 'danger';
  compact?: boolean;
  /** Full width with round ends. */
  pill?: boolean;
  disabled?: boolean;
  busy?: boolean;
  accessibilityHint?: string;
  testID?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  tone = 'primary',
  compact = false,
  pill = false,
  disabled = false,
  busy = false,
  accessibilityHint,
  testID,
}: Props) {
  const { colors } = useTheme();
  const primary = variant === 'primary';
  const inactive = disabled || busy;
  const accent = tone === 'danger' ? colors.danger : colors.primary;
  const fg = primary ? colors.onPrimary : accent;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      android_ripple={{ color: primary ? colors.onPrimary : accent }}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        pill && styles.pill,
        primary
          ? { backgroundColor: accent }
          : { borderColor: accent, borderWidth: compact ? 1.5 : 2 },
        (pressed || inactive) && styles.dimmed,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : null}
      <Text
        style={[styles.label, compact && styles.compactLabel, { color: fg }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  compact: {
    paddingHorizontal: spacing.sm + spacing.xs,
    flexGrow: 1,
  },
  label: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  pill: { borderRadius: 999, alignSelf: 'stretch' },
  compactLabel: { fontSize: fontSize.small },
  dimmed: { opacity: 0.7 },
});
