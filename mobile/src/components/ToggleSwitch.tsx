import { Check } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { minTouchTarget, useTheme } from '../theme/theme';
import { Spinner } from './Spinner';

type ToggleSwitchProps = {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  /** Accessible name, e.g. "Active state for <name>". */
  label: string;
  /** The change is being saved: shows a spinner and ignores presses. */
  pending?: boolean;
  disabled?: boolean;
  testID?: string;
};

const TRACK_WIDTH = 52;
const TRACK_HEIGHT = 32;
const KNOB = 24;
const TRAVEL = TRACK_WIDTH - KNOB - 8;

/** 52×32 switch inside a 48×48dp touch target. */
export function ToggleSwitch({
  checked,
  onCheckedChange,
  label,
  pending = false,
  disabled = false,
  testID,
}: ToggleSwitchProps) {
  const { colors } = useTheme();
  const offset = useRef(new Animated.Value(checked ? TRAVEL : 0)).current;

  useEffect(() => {
    Animated.timing(offset, {
      toValue: checked ? TRAVEL : 0,
      duration: 120,
      useNativeDriver: true,
    }).start();
  }, [checked, offset]);

  const locked = pending || disabled;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: locked, busy: pending }}
      onPress={() => {
        if (!locked) onCheckedChange(!checked);
      }}
      hitSlop={8}
      style={[styles.target, disabled && styles.disabled]}
    >
      <View
        style={[
          styles.track,
          checked
            ? {
                backgroundColor: colors.primary,
                borderColor: colors.primaryEdge,
              }
            : { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Animated.View
          style={[
            styles.knob,
            {
              backgroundColor: checked ? colors.onPrimary : colors.border,
              transform: [{ translateX: offset }],
            },
          ]}
        >
          {pending ? (
            <Spinner
              size={14}
              color={checked ? colors.primary : colors.surface}
            />
          ) : checked ? (
            <Check size={14} color={colors.primary} strokeWidth={3} />
          ) : null}
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    borderWidth: 2,
    padding: 2,
    justifyContent: 'center',
  },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
