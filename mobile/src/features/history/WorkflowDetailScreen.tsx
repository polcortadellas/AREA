import {
  findUnlinkedWorkflowServices,
  formatDateTime,
  formatDuration,
  formatServiceList,
  shortId,
  type Run,
  type RunStatus,
} from '@area/shared';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage } from '../../api';
import { Badge, type BadgeTone } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { fontSize, minTouchTarget, spacing, useTheme } from '../../theme/theme';
import { useWorkflowDetail } from './useWorkflowDetail';
import { WorkflowStepsCard } from './WorkflowStepsCard';

type FeedbackState = {
  tone: 'success' | 'error';
  message: string;
} | null;

export function runStatusTone(status: RunStatus): {
  tone: BadgeTone;
  icon: string;
} {
  switch (status) {
    case 'SUCCEEDED':
      return { tone: 'success', icon: '✓' };
    case 'FAILED':
    case 'DEAD':
      return { tone: 'danger', icon: '✕' };
    case 'RUNNING':
      return { tone: 'info', icon: '▶' };
    case 'PENDING':
    default:
      return { tone: 'warning', icon: '…' };
  }
}

export function WorkflowDetailScreen({
  route,
  navigation,
}: RootScreenProps<'WorkflowDetail'>) {
  const { workflowId, workflowName } = route.params;
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const {
    workflow,
    runs,
    about,
    linkedServices,
    reloadAll,
    reloadRuns,
    toggleEnabled,
    triggerRun,
  } = useWorkflowDetail(workflowId);

  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const wf = workflow.status === 'loaded' ? workflow.data : null;
  const displayName = wf?.name ?? workflowName;
  const isPaused = wf ? !wf.enabled : false;

  const unlinkedServices = useMemo(() => {
    if (
      !wf ||
      about.status !== 'loaded' ||
      linkedServices.status !== 'loaded'
    ) {
      return [];
    }
    return findUnlinkedWorkflowServices(
      about.data,
      linkedServices.data,
      wf.nodes,
    );
  }, [wf, about, linkedServices]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reloadAll({ silent: true });
    } finally {
      setRefreshing(false);
    }
  }, [reloadAll]);

  const handleToggle = async () => {
    if (!wf) return;
    setFeedback(null);
    setToggling(true);
    const nextEnabled = !wf.enabled;
    const ok = await toggleEnabled();
    setToggling(false);
    if (ok) {
      setFeedback({
        tone: 'success',
        message: t(
          nextEnabled
            ? 'workflows.resumedFeedback'
            : 'workflows.pausedFeedback',
          { name: displayName },
        ),
      });
    } else {
      setFeedback({
        tone: 'error',
        message: t('workflows.toggleFailed', { name: displayName }),
      });
    }
  };

  const handleTrigger = async () => {
    if (isPaused) return;
    setFeedback(null);
    setTriggering(true);
    const accepted = await triggerRun();
    setTriggering(false);
    if (accepted) {
      setFeedback({
        tone: 'success',
        message: t('history.triggered', { name: displayName }),
      });
    } else {
      setFeedback({
        tone: 'error',
        message: t('history.triggerFailed'),
      });
    }
  };

  return (
    <Screen
      testID="workflow-detail-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View style={styles.section}>
        <View style={styles.headerRow}>
          <View style={styles.titleColumn}>
            <Heading testID="workflow-detail-name">{displayName}</Heading>
            {wf ? (
              <View style={styles.badgeRow}>
                <Badge
                  testID="workflow-detail-status"
                  label={t(
                    wf.enabled ? 'workflows.active' : 'workflows.paused',
                  )}
                  tone={wf.enabled ? 'success' : 'muted'}
                  icon={wf.enabled ? '✓' : '⏸'}
                />
              </View>
            ) : null}
          </View>

          {wf ? (
            <View style={styles.switchWrapper}>
              <Switch
                testID="workflow-detail-toggle"
                value={wf.enabled}
                disabled={toggling}
                onValueChange={handleToggle}
                accessibilityLabel={t('workflows.toggleLabel', {
                  name: displayName,
                })}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.onPrimary}
              />
            </View>
          ) : null}
        </View>

        {isPaused ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {t('workflows.pausedNotice')}
          </Text>
        ) : null}

        {unlinkedServices.length > 0 ? (
          <View
            testID="workflow-detail-unlinked"
            style={[
              styles.warningBox,
              {
                backgroundColor: colors.surface,
                borderLeftColor: colors.warning,
              },
            ]}
          >
            <Text style={[styles.warningText, { color: colors.warning }]}>
              {t('workflows.unlinkedWarning.message', {
                count: unlinkedServices.length,
                services: formatServiceList(
                  unlinkedServices,
                  t('workflows.unlinkedWarning.conjunction'),
                ),
              })}
            </Text>
            <Button
              variant="secondary"
              label={t('workflows.unlinkedWarning.viewServices')}
              onPress={() => navigation.navigate('Services')}
            />
          </View>
        ) : null}

        {feedback ? (
          <StatusMessage
            testID="workflow-detail-feedback"
            tone={feedback.tone}
            message={feedback.message}
          />
        ) : null}

        <Button
          testID="workflow-detail-run-now"
          label={triggering ? t('history.running') : t('history.runNow')}
          disabled={isPaused || !wf}
          busy={triggering}
          accessibilityHint={
            isPaused ? t('history.runNowDisabledPaused') : undefined
          }
          onPress={handleTrigger}
        />
      </View>

      {wf ? (
        <WorkflowStepsCard
          workflow={wf}
          about={about.status === 'loaded' ? about.data : undefined}
        />
      ) : null}

      <View style={styles.section}>
        <View style={styles.runsHeader}>
          <Heading>{t('history.runsHeading')}</Heading>
          {runs.status === 'loaded' ? (
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {t('history.runsCount', { count: runs.data.length })}
            </Text>
          ) : null}
        </View>

        {runs.status === 'loading' ? (
          <StatusMessage
            testID="runs-loading"
            tone="info"
            message={t('history.loadingRuns')}
          />
        ) : runs.status === 'error' ? (
          <View style={styles.section}>
            <StatusMessage
              testID="runs-error"
              tone="error"
              message={`${t('history.loadRunsError')} ${requestFailureMessage(t, runs.failure)}`}
            />
            <Button
              variant="secondary"
              label={t('workflows.retry')}
              onPress={() => reloadRuns()}
            />
          </View>
        ) : runs.data.length === 0 ? (
          <View style={styles.emptyBox} testID="runs-empty">
            <Body style={styles.emptyTitle}>{t('history.emptyRunsTitle')}</Body>
            <Body muted>{t('history.emptyRunsDescription')}</Body>
          </View>
        ) : (
          <View
            testID="runs-list"
            accessibilityRole="list"
            style={styles.runsList}
          >
            {runs.data.map(run => (
              <RunRow
                key={run.id}
                run={run}
                locale={i18n.language}
                onPress={() =>
                  navigation.navigate('RunDetail', {
                    workflowId,
                    runId: run.id,
                    workflowName: displayName,
                  })
                }
              />
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

function RunRow({
  run,
  locale,
  onPress,
}: {
  run: Run;
  locale: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const statusLabel = t(`history.runStatus.${run.status}`);
  const { tone, icon } = runStatusTone(run.status);
  const created = formatDateTime(run.created_at, locale);
  const duration = formatDuration(run.started_at, run.finished_at);

  return (
    <Pressable
      testID={`run-row-${run.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`#${shortId(run.id)}, ${statusLabel}`}
      accessibilityHint={t('history.openRunHint')}
      style={({ pressed }) => [
        styles.runCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.runTopRow}>
        <Text style={[styles.runId, { color: colors.text }]}>
          #{shortId(run.id)}
        </Text>
        <Badge label={statusLabel} tone={tone} icon={icon} />
      </View>

      <View style={styles.runMetaRow}>
        {created ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {created}
          </Text>
        ) : null}
        {duration ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {duration}
          </Text>
        ) : null}
      </View>

      {run.error ? (
        <Text
          numberOfLines={2}
          style={[styles.runError, { color: colors.danger }]}
        >
          {run.error}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  titleColumn: { flex: 1, gap: spacing.xs },
  badgeRow: { flexDirection: 'row', alignItems: 'center' },
  switchWrapper: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { fontSize: fontSize.small },
  warningBox: {
    borderLeftWidth: 4,
    borderRadius: 8,
    padding: spacing.md,
    gap: spacing.sm,
  },
  warningText: { fontSize: fontSize.small },
  runsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  emptyBox: { gap: spacing.xs },
  emptyTitle: { fontWeight: '600' },
  runsList: { gap: spacing.sm },
  runCard: {
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.xs,
  },
  pressed: { opacity: 0.75 },
  runTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  runId: {
    fontSize: fontSize.body,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  runMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  runError: { fontSize: fontSize.small, fontFamily: 'monospace' },
});
