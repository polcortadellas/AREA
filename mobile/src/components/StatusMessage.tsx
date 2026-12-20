import { StyleSheet, Text, View } from 'react-native';

import { fontFamily, fontSize, spacing, useTheme } from '../theme/theme';

type Props = {
  tone: 'info' | 'success' | 'error';
  message: string;
  testID?: string;
};

/** Inline status line announced by TalkBack when it changes. */
export function StatusMessage({ tone, message, testID }: Props) {
  const { colors } = useTheme();
  const color =
    tone === 'error'
      ? colors.danger
      : tone === 'success'
        ? colors.success
        : colors.textMuted;

  return (
    <View
      testID={testID}
      accessible
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      accessibilityLabel={message}
      // Surface card, 2dp edge and a hard 4dp shadow in the tone's colour.
      style={[
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: color,
          boxShadow: `4px 4px 0px ${color}`,
        },
      ]}
    >
      <Text style={[styles.text, { color: colors.text }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 2,
  },
  text: { flex: 1, fontSize: fontSize.body, fontFamily: fontFamily.regular },
});
