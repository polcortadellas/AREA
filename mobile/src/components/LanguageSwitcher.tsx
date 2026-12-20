import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { setLanguage, supportedLanguages, type Language } from '../i18n';
import {
  fontFamily,
  fontSize,
  minTouchTarget,
  spacing,
  useTheme,
} from '../theme/theme';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const current = i18n.resolvedLanguage as Language;

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('language.label')}
      style={styles.group}
    >
      {supportedLanguages.map(lng => {
        const selected = lng === current;
        // Native name ("English", "Español") so users can find their language
        // even when the UI is in a language they do not read.
        const name = t(`language.${lng}`, { lng });
        return (
          <Pressable
            key={lng}
            testID={`language-${lng}`}
            onPress={() => setLanguage(lng)}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: selected }}
            accessibilityLanguage={lng}
            style={[
              styles.option,
              selected && styles.optionSelected,
              { borderColor: selected ? colors.inkStrong : colors.border },
            ]}
          >
            <View
              importantForAccessibility="no"
              style={[
                styles.radio,
                { borderColor: selected ? colors.inkStrong : colors.border },
              ]}
            >
              {selected ? (
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: colors.primary,
                      borderColor: colors.primaryEdge,
                    },
                  ]}
                />
              ) : null}
            </View>
            <Text style={[styles.label, { color: colors.text }]}>{name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  option: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderRadius: 8,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: { borderWidth: 2 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  label: { fontSize: fontSize.body, fontFamily: fontFamily.regular },
});
