import { useId, useState, type Ref } from 'react';
import { Eye, EyeOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import {
  fontFamily,
  fontSize,
  minTouchTarget,
  spacing,
  useTheme,
} from '../theme/theme';

type Props = Omit<TextInputProps, 'style' | 'accessibilityLabel'> & {
  /** To move the focus here, such as from the previous field's "next" key. */
  ref?: Ref<TextInputInstance>;
  label: string;
  hint?: string;
  error?: string | null;
};

/**
 * Labelled text input. The visible label is also the accessible name, the hint
 * is read after it, and an error is announced as soon as it appears. A password
 * (`secureTextEntry`) gets a button to show or hide it.
 *
 * No accessibilityLabel: on Android it replaces what the user typed, and
 * TalkBack would only ever read the label.
 */
export function TextField({
  label,
  hint,
  error,
  secureTextEntry = false,
  ...inputProps
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const labelId = useId();
  const [revealed, setRevealed] = useState(false);
  const ToggleIcon = revealed ? EyeOff : Eye;

  return (
    <View style={styles.container}>
      <Text nativeID={labelId} style={[styles.label, { color: colors.text }]}>
        {label}
      </Text>
      {hint ? (
        <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
      <View>
        <TextInput
          {...inputProps}
          secureTextEntry={secureTextEntry && !revealed}
          accessibilityLabelledBy={labelId}
          accessibilityHint={error ?? hint}
          accessibilityState={{ disabled: inputProps.editable === false }}
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            secureTextEntry && styles.inputWithToggle,
            {
              color: colors.text,
              backgroundColor: colors.background,
              borderColor: error ? colors.danger : colors.border,
            },
          ]}
        />
        {secureTextEntry ? (
          <Pressable
            testID={
              inputProps.testID ? `${inputProps.testID}-toggle` : undefined
            }
            onPress={() => setRevealed(value => !value)}
            accessibilityRole="button"
            accessibilityLabel={t(
              revealed ? 'auth.hidePassword' : 'auth.showPassword',
            )}
            style={styles.toggle}
          >
            <ToggleIcon size={22} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          style={[styles.error, { color: colors.danger }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  hint: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  input: {
    minHeight: minTouchTarget,
    borderWidth: 2,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
    fontFamily: fontFamily.regular,
  },
  inputWithToggle: { paddingRight: minTouchTarget + spacing.xs },
  toggle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
});
