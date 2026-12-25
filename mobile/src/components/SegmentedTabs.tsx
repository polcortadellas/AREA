import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  fontFamily,
  fontSize,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '../theme/theme';

type Option<T extends string> = { value: T; label: string };

/** Two or three tabs: 48dp segments in a 56dp track. */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: ReadonlyArray<Option<T>>;
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: colors.surfaceMuted }]}
    >
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              // Selected: a lime fill with a primaryEdge outline; lime is
              // never text.
              selected && [
                styles.selected,
                {
                  backgroundColor: colors.primary,
                  borderColor: colors.primaryEdge,
                },
              ],
            ]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: selected ? colors.onPrimary : colors.textMuted,
                  fontFamily: selected
                    ? fontFamily.semibold
                    : fontFamily.medium,
                },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    minHeight: minTouchTarget + 8,
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.full,
  },
  segment: {
    flex: 1,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
  },
  selected: { borderWidth: 2 },
  label: { fontSize: fontSize.small, textAlign: 'center' },
});
