import { serviceDisplayName, serviceMonogram } from '@area/shared';
import {
  FlaskConical,
  GitBranch,
  Mail,
  MessageSquare,
  Split,
  Timer,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { fontFamily, fontSize, radius, useTheme } from '../theme/theme';

// Generic glyphs, not third-party logos. A service missing here gets a monogram.
const SERVICE_ICONS: Partial<Record<string, LucideIcon>> = {
  discord: MessageSquare,
  dummy: FlaskConical,
  email: Mail,
  github: GitBranch,
  timer: Timer,
};

const SIZES = {
  22: { icon: 14, text: 10, radius: radius.sm },
  24: { icon: 16, text: 11, radius: radius.sm },
  40: { icon: 20, text: 14, radius: radius.md },
} as const;

export function ServiceBadge({
  service,
  size = 22,
  showName = false,
}: {
  service: string;
  size?: keyof typeof SIZES;
  showName?: boolean;
}) {
  const { colors } = useTheme();
  const Icon = SERVICE_ICONS[service];
  const dims = SIZES[size];

  return (
    <View style={styles.row}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.tile,
          {
            width: size,
            height: size,
            borderRadius: dims.radius,
            borderColor: colors.cardBorder,
            backgroundColor: Icon ? colors.surfaceMuted : colors.primarySoft,
          },
        ]}
      >
        {Icon ? (
          <Icon size={dims.icon} color={colors.text} />
        ) : (
          <Text
            style={[
              styles.monogram,
              { fontSize: dims.text, color: colors.primary },
            ]}
          >
            {serviceMonogram(service)}
          </Text>
        )}
      </View>
      {showName ? (
        <Text style={[styles.name, { color: colors.text }]}>
          {serviceDisplayName(service)}
        </Text>
      ) : null}
    </View>
  );
}

/** Same tile as a ServiceBadge, for condition steps. */
export function ConditionBadge() {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        styles.conditionTile,
        {
          borderColor: colors.cardBorder,
          backgroundColor: colors.surfaceMuted,
        },
      ]}
    >
      <Split size={14} color={colors.text} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tile: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  conditionTile: { width: 22, height: 22, borderRadius: radius.sm },
  monogram: { fontFamily: fontFamily.semibold },
  name: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
});
