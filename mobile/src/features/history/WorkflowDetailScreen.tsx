import {
  findUnlinkedWorkflowServices,
  formatDateTime,
  formatDuration,
  formatServiceList,
  serviceDisplayName,
  shortId,
  type Run,
} from '@area/shared';
import { useCallback, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage } from '../../api';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { SegmentedTabs } from '../../components/SegmentedTabs';
import { StatusBadge } from '../../components/StatusBadge';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import {
  fontFamily,
  fontSize,
  radius,
  spacing,
  useTheme,
} from '../../theme/theme';
import { useWorkflowDetail } from './useWorkflowDetail';
import { WorkflowStepsCard } from './WorkflowStepsCard';
import { useLanguage, useServerMessage } from '../../i18n';

// An i18n key, not text, so a message on screen follows a language switch.
type FeedbackState = {
  tone: 'success' | 'error';
  key:
    | 'workflows.resumedFeedback'
    | 'workflows.pausedFeedback'
    | 'workflows.toggleFailed'
    | 'history.triggered'
    | 'history.triggerFailed';
  name: string;
} | null;

export function WorkflowDetailScreen({
  route,
  navigation,
}: RootScreenProps<'WorkflowDetail'>) {
  const { workflowId, workflowName } = route.params;
  const { t, i18n } = useTranslation();
  const language = useLanguage();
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
  const [tab, setTab] = useState<'runs' | 'steps'>('runs');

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
        key: nextEnabled
          ? 'workflows.resumedFeedback'
          : 'workflows.pausedFeedback',
        name: displayName,
      });
    } else {
      setFeedback({
        tone: 'error',
        key: 'workflows.toggleFailed',
        name: displayName,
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
        key: 'history.triggered',
        name: displayName,
      });
    } else {
      setFeedback({
        tone: 'error',
        key: 'history.triggerFailed',
        name: displayName,
      });
    }
  };

  return (
    <Screen
      testID="workflow-detail-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View
        style={[
          styles.topCard,
          { backgroundColor: colors.surface, borderColor: colors.inkStrong },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.titleColumn}>
            <Heading testID="workflow-detail-name">{displayName}</Heading>
            {wf ? (
              <View style={styles.badgeRow}>
                <StatusBadge
                  testID="workflow-detail-status"
                  kind="workflow"
                  status={wf.enabled ? 'active' : 'paused'}
                />
              </View>
            ) : null}
          </View>

          {wf ? (
            <ToggleSwitch
              testID="workflow-detail-toggle"
              checked={wf.enabled}
              pending={toggling}
              onCheckedChange={handleToggle}
              label={t('workflows.toggleLabel', { name: displayName })}
            />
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
                borderColor: colors.warning,
                boxShadow: `4px 4px 0px ${colors.warning}`,
              },
            ]}
          >
            <Text style={[styles.warningText, { color: colors.text }]}>
              {t('workflows.unlinkedWarning.message', {
                count: unlinkedServices.length,
                services: formatServiceList(
                  unlinkedServices.map(service =>
                    serviceDisplayName(service, language),
                  ),
                  t('workflows.unlinkedWarning.conjunction'),
                ),
              })}
            </Text>
            <Button
              variant="secondary"
              label={t('workflows.unlinkedWarning.viewServices')}
              onPress={() =>
                navigation.navigate('Main', { screen: 'Services' })
              }
            />
          </View>
        ) : null}

        {feedback ? (
          <StatusMessage
            testID="workflow-detail-feedback"
            tone={feedback.tone}
            message={t(feedback.key, { name: feedback.name })}
          />
        ) : null}

        <Button
          pill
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

      <SegmentedTabs
        testID="workflow-detail-tabs"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'runs', label: t('history.runsHeading') },
          { value: 'steps', label: t('history.stepsHeading') },
        ]}
      />

      {tab === 'steps' ? (
        wf ? (
          <WorkflowStepsCard
            workflow={wf}
            about={about.status === 'loaded' ? about.data : undefined}
          />
        ) : null
      ) : (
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
              <Body style={styles.emptyTitle}>
                {t('history.emptyRunsTitle')}
              </Body>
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
      )}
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
  const serverMessage = useServerMessage();
  const { colors } = useTheme();
  const statusLabel = t(`history.runStatus.${run.status}`);
  const created = formatDateTime(run.created_at, locale);
  const duration = formatDuration(run.started_at, run.finished_at, locale);
  const error = run.error ? serverMessage(run.error) : null;

  return (
    <Pressable
      testID={`run-row-${run.id}`}
      onPress={onPress}
      accessibilityRole="button"
      // The label replaces the row's own text, so it says all of it.
      accessibilityLabel={[
        `#${shortId(run.id)}`,
        statusLabel,
        created,
        duration,
        error,
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={t('history.openRunHint')}
      style={({ pressed }) => [
        styles.runCard,
        { backgroundColor: colors.surface, borderColor: colors.cardBorder },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.runBody}>
        <View style={styles.runTopRow}>
          <StatusBadge kind="run" status={run.status} />
          <Text style={[styles.runId, { color: colors.textMuted }]}>
            #{shortId(run.id)}
          </Text>
        </View>

        <Text style={[styles.meta, { color: colors.textMuted }]}>
          {[created, duration].filter(Boolean).join(' · ')}
        </Text>

        {error ? (
          <Text
            numberOfLines={1}
            style={[styles.runError, { color: colors.danger }]}
          >
            {error}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  topCard: {
    borderWidth: 2,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  titleColumn: { flex: 1, gap: spacing.xs + 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center' },
  meta: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  warningBox: {
    borderWidth: 2,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  warningText: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  runsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  emptyBox: { gap: spacing.xs },
  emptyTitle: { fontFamily: fontFamily.semibold },
  runsList: { gap: spacing.sm },
  runCard: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm + 4,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
  },
  runBody: { flex: 1, gap: spacing.xs + 2 },
  pressed: { opacity: 0.75 },
  runTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  runId: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
  runError: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
});
