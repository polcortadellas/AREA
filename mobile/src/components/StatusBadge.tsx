import type { RunStatus, RunStepStatus } from '@area/shared';
import {
  CircleCheck,
  CircleMinus,
  CirclePause,
  CircleX,
  Clock,
  OctagonX,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { fontFamily, useTheme, type Colors } from '../theme/theme';
import { Spinner } from './Spinner';

type WorkflowStatus = 'active' | 'paused';
type Status = WorkflowStatus | RunStatus | RunStepStatus;

type StatusBadgeProps = {
  size?: 'sm' | 'md';
  testID?: string;
} & (
  | { kind: 'workflow'; status: WorkflowStatus }
  | { kind: 'run'; status: RunStatus }
  | { kind: 'step'; status: RunStepStatus }
);

type Tone = {
  icon: LucideIcon | 'spinner';
  fg: keyof Colors;
  bg: keyof Colors | 'transparent';
  border?: keyof Colors;
  dashed?: boolean;
};

const TONES: Record<Status, Tone> = {
  active: { icon: CircleCheck, fg: 'success', bg: 'successSoft' },
  paused: { icon: CirclePause, fg: 'warning', bg: 'warningSoft' },
  PENDING: { icon: Clock, fg: 'skipped', bg: 'skippedSoft' },
  RUNNING: { icon: 'spinner', fg: 'info', bg: 'infoSoft' },
  SUCCEEDED: { icon: CircleCheck, fg: 'success', bg: 'successSoft' },
  FAILED: { icon: CircleX, fg: 'danger', bg: 'dangerSoft' },
  DEAD: { icon: OctagonX, fg: 'onPrimary', bg: 'danger' },
  SKIPPED: {
    icon: CircleMinus,
    fg: 'skipped',
    bg: 'transparent',
    border: 'border',
    dashed: true,
  },
};

/** Icon, label and tone for a workflow, run or step status: never colour alone. */
export function StatusBadge({
  size = 'sm',
  testID,
  ...badge
}: StatusBadgeProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tone = TONES[badge.status];
  const fg = colors[tone.fg];
  const label =
    badge.kind === 'workflow'
      ? t(`workflows.${badge.status}`)
      : badge.kind === 'run'
        ? t(`history.runStatus.${badge.status}`)
        : t(`history.stepStatus.${badge.status}`);
  const Icon = tone.icon;
  const bg = tone.bg === 'transparent' ? 'transparent' : colors[tone.bg];

  return (
    <View
      testID={testID}
      style={[
        styles.badge,
        size === 'sm' ? styles.sm : styles.md,
        tone.dashed && styles.dashed,
        {
          backgroundColor: bg,
          borderColor: tone.border ? colors[tone.border] : bg,
        },
      ]}
    >
      {Icon === 'spinner' ? (
        <Spinner color={fg} />
      ) : (
        <Icon size={14} color={fg} />
      )}
      <Text
        style={[
          styles.label,
          size === 'sm' ? styles.smText : styles.mdText,
          { color: fg },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  sm: { minHeight: 24, paddingHorizontal: 8 },
  md: { minHeight: 28, paddingHorizontal: 10 },
  label: { fontFamily: fontFamily.medium },
  smText: { fontSize: 12 },
  mdText: { fontSize: 13 },
  dashed: { borderStyle: 'dashed' },
});
