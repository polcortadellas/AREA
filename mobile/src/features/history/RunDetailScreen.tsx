import {
  findNodeDefinition,
  formatDateTime,
  formatDuration,
  formatJson,
  hasRecordEntries,
  orderRunSteps,
  type RunStepStatus,
  type WorkflowNode,
} from '@area/shared';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage } from '../../api';
import { Badge, type BadgeTone } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { fontFamily, fontSize, spacing, useTheme } from '../../theme/theme';
import { useRunDetail } from './useWorkflowDetail';
import { runStatusTone } from './WorkflowDetailScreen';

function stepStatusTone(status: RunStepStatus): BadgeTone {
  switch (status) {
    case 'SUCCEEDED':
      return 'success';
    case 'FAILED':
      return 'danger';
    case 'RUNNING':
      return 'info';
    case 'SKIPPED':
      return 'muted';
    case 'PENDING':
    default:
      return 'warning';
  }
}

export function RunDetailScreen({ route }: RootScreenProps<'RunDetail'>) {
  const { workflowId, runId, workflowName } = route.params;
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { run, workflow, about, reloadAll, reloadRun } = useRunDetail(
    workflowId,
    runId,
  );
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reloadAll({ silent: true });
    } finally {
      setRefreshing(false);
    }
  }, [reloadAll]);

  const wf = workflow.status === 'loaded' ? workflow.data : null;
  const aboutData = about.status === 'loaded' ? about.data : undefined;
  const na = t('history.notAvailable');

  if (run.status === 'loading') {
    return (
      <Screen
        testID="run-detail-screen"
        refreshing={refreshing}
        onRefresh={handleRefresh}
      >
        <StatusMessage
          testID="run-detail-loading"
          tone="info"
          message={t('history.loadingRunDetail')}
        />
      </Screen>
    );
  }

  if (run.status === 'error') {
    return (
      <Screen
        testID="run-detail-screen"
        refreshing={refreshing}
        onRefresh={handleRefresh}
      >
        <View style={styles.section}>
          <StatusMessage
            testID="run-detail-error"
            tone="error"
            message={`${t('history.loadRunDetailError')} ${requestFailureMessage(t, run.failure)}`}
          />
          <Button
            variant="secondary"
            label={t('workflows.retry')}
            onPress={() => reloadRun()}
          />
        </View>
      </Screen>
    );
  }

  const detail = run.data;
  const tone = runStatusTone(detail.status);
  const nodeIndex = new Map<string, WorkflowNode>(
    (wf?.nodes ?? []).map(node => [node.id, node]),
  );
  const orderedSteps = orderRunSteps(detail.steps, wf);

  const created = formatDateTime(detail.created_at, i18n.language);
  const started = formatDateTime(detail.started_at, i18n.language);
  const finished = formatDateTime(detail.finished_at, i18n.language);
  const duration = formatDuration(detail.started_at, detail.finished_at);

  return (
    <Screen
      testID="run-detail-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.surface, borderColor: colors.cardBorder },
        ]}
      >
        <View style={styles.rowBetween}>
          <Heading>{t('history.runHeading')}</Heading>
          <Badge
            testID="run-detail-status"
            label={t(`history.runStatus.${detail.status}`)}
            tone={tone}
          />
        </View>

        <Body muted>{workflowName}</Body>

        <View style={styles.metaGrid}>
          <MetaLine label={t('history.runId')} value={detail.id} mono />
          <MetaLine label={t('history.createdAt')} value={created ?? na} />
          <MetaLine label={t('history.startedAt')} value={started ?? na} />
          <MetaLine label={t('history.finishedAt')} value={finished ?? na} />
          <MetaLine label={t('history.duration')} value={duration ?? na} />
        </View>

        {detail.error ? (
          <StatusMessage
            testID="run-detail-run-error"
            tone="error"
            message={`${t('history.runError')}: ${detail.error}`}
          />
        ) : null}

        <View style={styles.subSection}>
          <Text style={[styles.subHeading, { color: colors.text }]}>
            {t('history.triggerPayload')}
          </Text>
          {hasRecordEntries(detail.trigger_payload) ? (
            <View
              style={[
                styles.codeBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <Text
                selectable
                style={[styles.codeText, { color: colors.text }]}
              >
                {formatJson(detail.trigger_payload)}
              </Text>
            </View>
          ) : (
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {t('history.emptyPayload')}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Heading>{t('history.runStepsHeading')}</Heading>
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {t('history.runStepsCount', { count: orderedSteps.length })}
          </Text>
        </View>

        {orderedSteps.length === 0 ? (
          <Body muted testID="run-detail-empty-steps">
            {t('history.emptyRunSteps')}
          </Body>
        ) : (
          <View
            testID="run-detail-steps"
            accessibilityRole="list"
            style={styles.stepsList}
          >
            {orderedSteps.map((step, index) => {
              const nodeMeta = nodeIndex.get(step.node_id);
              const nodeMatch = nodeMeta
                ? findNodeDefinition(aboutData, nodeMeta)
                : undefined;
              const stepTone = stepStatusTone(step.status);
              const stepStarted = formatDateTime(
                step.started_at,
                i18n.language,
              );
              const stepFinished = formatDateTime(
                step.finished_at,
                i18n.language,
              );
              const stepDuration = formatDuration(
                step.started_at,
                step.finished_at,
              );
              const nextRetry = formatDateTime(
                step.next_retry_at,
                i18n.language,
              );
              const hasOutput =
                step.output !== null && step.output !== undefined;

              return (
                <View
                  key={step.node_id}
                  testID={`run-step-${step.node_id}`}
                  style={[
                    styles.stepCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.cardBorder,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.badges}>
                      <Badge
                        label={t('history.stepNumber', { index: index + 1 })}
                        tone="muted"
                      />
                      {nodeMeta ? (
                        <Badge
                          label={t(`history.nodeKind.${nodeMeta.kind}`)}
                          tone="info"
                        />
                      ) : null}
                    </View>
                    <Badge
                      testID={`run-step-status-${step.node_id}`}
                      label={t(`history.stepStatus.${step.status}`)}
                      tone={stepTone}
                    />
                  </View>

                  <View style={styles.stepTitleBlock}>
                    {nodeMatch ? (
                      <Text
                        style={[styles.serviceLabel, { color: colors.text }]}
                      >
                        {nodeMatch.service.name} · {nodeMatch.nodeDef.name}
                      </Text>
                    ) : null}
                    <Text style={[styles.stepNodeId, { color: colors.text }]}>
                      {step.node_id}
                      {nodeMeta && nodeMeta.type !== step.node_id
                        ? ` (${nodeMeta.type})`
                        : ''}
                    </Text>
                  </View>

                  <View style={styles.metaGrid}>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {step.attempt > 0
                        ? t('history.attempt', { count: step.attempt })
                        : t('history.notExecuted')}
                    </Text>
                    {nextRetry ? (
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {t('history.nextRetryAt')}: {nextRetry}
                      </Text>
                    ) : null}
                    {stepStarted ? (
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {t('history.startedAt')}: {stepStarted}
                      </Text>
                    ) : null}
                    {stepFinished ? (
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {t('history.finishedAt')}: {stepFinished}
                      </Text>
                    ) : null}
                    {stepDuration ? (
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {t('history.duration')}: {stepDuration}
                      </Text>
                    ) : null}
                  </View>

                  {step.status === 'SKIPPED' ? (
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {t('history.skippedNotice')}
                    </Text>
                  ) : null}

                  {step.error ? (
                    <StatusMessage
                      testID={`run-step-error-${step.node_id}`}
                      tone="error"
                      message={`${t('history.stepError')}: ${step.error}`}
                    />
                  ) : null}

                  <View style={styles.subSection}>
                    <Text style={[styles.subHeading, { color: colors.text }]}>
                      {t('history.output')}
                    </Text>
                    {hasOutput ? (
                      <View
                        style={[
                          styles.codeBox,
                          {
                            backgroundColor: colors.surfaceMuted,
                            borderColor: colors.cardBorder,
                          },
                        ]}
                      >
                        <Text
                          selectable
                          style={[styles.codeText, { color: colors.text }]}
                        >
                          {formatJson(step.output)}
                        </Text>
                      </View>
                    ) : (
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {t('history.noOutput')}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </Screen>
  );
}

function MetaLine({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.meta, { color: colors.textMuted }]}>
      <Text style={[styles.metaLabel, { color: colors.text }]}>{label}: </Text>
      <Text selectable={mono} style={mono ? styles.mono : undefined}>
        {value}
      </Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  summaryCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  metaGrid: { gap: spacing.xs },
  meta: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  metaLabel: { fontFamily: fontFamily.semibold },
  mono: { fontFamily: fontFamily.mono },
  subSection: { gap: spacing.xs, paddingTop: spacing.xs },
  subHeading: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  codeBox: {
    borderWidth: 1,
    borderRadius: 6,
    padding: spacing.sm,
  },
  codeText: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
  stepsList: { gap: spacing.sm },
  stepCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.sm,
  },
  stepTitleBlock: { gap: spacing.xs },
  serviceLabel: {
    fontSize: fontSize.body,
    fontFamily: fontFamily.semibold,
    textTransform: 'capitalize',
  },
  stepNodeId: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
});
