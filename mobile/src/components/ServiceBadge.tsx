import { serviceDisplayName, serviceMonogram } from '@area/shared';
import {
  CloudSun,
  FlaskConical,
  GitBranch,
  Mail,
  MessageSquare,
  Music,
  Split,
  Timer,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import {
  fontFamily,
  fontSize,
  memphis,
  radius,
  serviceColor,
  useTheme,
} from '../theme/theme';
import { useLanguage } from '../i18n';

// Generic glyphs, not third-party logos. A service missing here gets a monogram.
const SERVICE_ICONS: Partial<Record<string, LucideIcon>> = {
  discord: MessageSquare,
  dummy: FlaskConical,
  email: Mail,
  github: GitBranch,
  openweather: CloudSun,
  spotify: Music,
  timer: Timer,
};

const SIZES = {
  22: { icon: 14, text: 10, radius: 5, border: 1.5 },
  24: { icon: 16, text: 11, radius: radius.sm, border: 1.5 },
  30: { icon: 18, text: 12, radius: 7, border: 1.5 },
  40: { icon: 20, text: 14, radius: 10, border: 2 },
} as const;

/** The service's bright, the same in both themes; grey when unknown. */
export function serviceFill(service: string) {
  return serviceColor[service] ?? memphis.grey;
}

/** Just the glyph (or monogram) in m-ink, for tiles drawn by the caller. */
export function ServiceGlyph({
  service,
  size = 24,
}: {
  service: string;
  size?: number;
}) {
  const Icon = SERVICE_ICONS[service];
  return Icon ? (
    <Icon size={size} color={memphis.ink} />
  ) : (
    <Text
      style={[
        styles.monogram,
        { fontSize: Math.round(size * 0.75), color: memphis.ink },
      ]}
    >
      {serviceMonogram(service)}
    </Text>
  );
}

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
  const language = useLanguage();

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
            borderWidth: dims.border,
            // Known service: its bright with an m-ink edge. Unknown: a
            // monogram on lime (a fill, with onPrimary on it).
            borderColor: Icon ? memphis.ink : colors.primaryEdge,
            backgroundColor: Icon ? serviceFill(service) : colors.primary,
          },
        ]}
      >
        {Icon ? (
          <Icon size={dims.icon} color={memphis.ink} />
        ) : (
          <Text
            style={[
              styles.monogram,
              { fontSize: dims.text, color: colors.onPrimary },
            ]}
          >
            {serviceMonogram(service)}
          </Text>
        )}
      </View>
      {showName ? (
        <Text style={[styles.name, { color: colors.text }]}>
          {serviceDisplayName(service, language)}
        </Text>
      ) : null}
    </View>
  );
}

/** Same tile as a ServiceBadge, for condition steps: yellow, like the step. */
export function ConditionBadge() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        styles.conditionTile,
        { borderColor: memphis.ink, backgroundColor: memphis.yellow },
      ]}
    >
      <Split size={14} color={memphis.ink} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tile: { alignItems: 'center', justifyContent: 'center' },
  conditionTile: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  monogram: { fontFamily: fontFamily.display },
  name: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
});
