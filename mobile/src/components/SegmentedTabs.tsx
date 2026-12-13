import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  fontFamily,
  fontSize,
  radius,
  spacing,
  useTheme,
} from '../theme/theme';

type Option<T extends string> = { value: T; label: string };

/** Two or three tabs: 44dp segments in a 52dp track. */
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
              selected && [
                styles.selected,
                { backgroundColor: colors.surface },
              ],
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: selected ? colors.primary : colors.textMuted,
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
    minHeight: 52,
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.full,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
  },
  selected: { elevation: 1 },
  label: { fontSize: fontSize.small },
});
