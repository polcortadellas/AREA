import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { hardShadow, pressedStyle } from '../theme/memphis';
import {
  borderWidth,
  fontFamily,
  fontSize,
  minTouchTarget,
  radius,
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
  const danger = tone === 'danger';
  const inactive = disabled || busy;
  // Primary: a lime (or danger) fill with a hard shadow. Secondary: an
  // outline in ink, or in danger for a destructive action. Lime is never text.
  const fill = danger ? colors.danger : colors.primary;
  const fg = primary
    ? danger
      ? colors.onStatus
      : colors.onPrimary
    : danger
      ? colors.danger
      : colors.text;
  const edge = primary
    ? danger
      ? colors.danger
      : colors.primaryEdge
    : danger
      ? colors.danger
      : colors.inkStrong;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        pill && styles.pill,
        {
          borderColor: edge,
          backgroundColor: primary ? fill : colors.surface,
        },
        primary && !inactive && hardShadow(colors.shadow),
        pressed && !inactive && pressedStyle,
        inactive && styles.dimmed,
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
    borderRadius: radius.md,
    borderWidth: borderWidth.card,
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
  dimmed: { opacity: 0.5 },
});
