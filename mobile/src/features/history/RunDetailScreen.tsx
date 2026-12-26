import {
  formatDateTime,
  formatDuration,
  hasRecordEntries,
  nodeTitle,
  orderRunSteps,
  orderWorkflowNodes,
  type RunStep,
  type RunStepStatus,
  type WorkflowNode,
} from '@area/shared';
import {
  Check,
  CircleMinus,
  Clock,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage } from '../../api';
import { Badge } from '../../components/Badge';
import { JsonBlock } from '../../components/Collapsible';
import { ConditionBadge, ServiceBadge } from '../../components/ServiceBadge';
import { Spinner } from '../../components/Spinner';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusBadge } from '../../components/StatusBadge';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import {
  fontFamily,
  fontSize,
  radius,
  spacing,
  useTheme,
  type Colors,
} from '../../theme/theme';
import { useRunDetail } from './useWorkflowDetail';
import { useLanguage, useServerMessage } from '../../i18n';
import { SelectableText } from '../../components/SelectableText';

export function RunDetailScreen({ route }: RootScreenProps<'RunDetail'>) {
  const { workflowId, runId, workflowName } = route.params;
  const { t, i18n } = useTranslation();
  const language = useLanguage();
  const serverMessage = useServerMessage();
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
  const nodeIndex = new Map<string, WorkflowNode>(
    (wf?.nodes ?? []).map(node => [node.id, node]),
  );
  const branches = new Map<string, 'true' | 'false'>();
  if (wf) {
    for (const { node, branch } of orderWorkflowNodes(wf.nodes, wf.edges)) {
      if (branch) branches.set(node.id, branch);
    }
  }
  const orderedSteps = orderRunSteps(detail.steps, wf);
  const anyFailed = detail.steps.some(step => step.status === 'FAILED');

  const timings = [
    [t('history.createdAt'), formatDateTime(detail.created_at, i18n.language)],
    [t('history.startedAt'), formatDateTime(detail.started_at, i18n.language)],
    [
      t('history.finishedAt'),
      formatDateTime(detail.finished_at, i18n.language),
    ],
    [
      t('history.duration'),
      formatDuration(detail.started_at, detail.finished_at, i18n.language),
    ],
  ] as const;

  const routedNote = (step: RunStep) => {
    const result = (step.output as { result?: unknown } | null)?.result;
    if (typeof result !== 'boolean') return null;
    return t(result ? 'history.routedTrue' : 'history.routedFalse');
  };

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
          <StatusBadge
            testID="run-detail-status"
            kind="run"
            status={detail.status}
            size="md"
          />
        </View>

        <Body muted>{workflowName}</Body>

        <View style={styles.runIdBlock}>
          <Text style={[styles.label, { color: colors.textMuted }]}>
            {t('history.runId')}
          </Text>
          <SelectableText
            testID="run-detail-id"
            style={[styles.mono, { color: colors.text }]}
          >
            {detail.id}
          </SelectableText>
        </View>

        <View
          style={[
            styles.timingGrid,
            {
              backgroundColor: colors.cardBorder,
              borderColor: colors.cardBorder,
            },
          ]}
        >
          {timings.map(([label, value]) => (
            <View
              key={label}
              style={[
                styles.timingCell,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={[styles.label, { color: colors.textMuted }]}>
                {label}
              </Text>
              <Text style={[styles.timingValue, { color: colors.text }]}>
                {value ?? na}
              </Text>
            </View>
          ))}
        </View>

        {detail.error ? (
          <StatusMessage
            testID="run-detail-run-error"
            tone="error"
            message={`${t('history.runError')}: ${serverMessage(detail.error)}`}
          />
        ) : null}

        <JsonBlock
          testID="run-detail-payload"
          title={t('history.triggerPayload')}
          data={
            hasRecordEntries(detail.trigger_payload)
              ? detail.trigger_payload
              : null
          }
          emptyText={t('history.emptyPayload')}
        />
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
            <View
              style={[styles.spine, { backgroundColor: colors.cardBorder }]}
            />
            {orderedSteps.map((step, index) => {
              const nodeMeta = nodeIndex.get(step.node_id);
              const title = nodeMeta
                ? nodeTitle(aboutData, nodeMeta, language)
                : null;
              const branch = branches.get(step.node_id);
              const skipped = step.status === 'SKIPPED';
              const failed = step.status === 'FAILED';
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
                i18n.language,
              );
              const nextRetry = formatDateTime(
                step.next_retry_at,
                i18n.language,
              );
              const routed =
                nodeMeta?.kind === 'condition' ? routedNote(step) : null;

              return (
                <View key={step.node_id} style={styles.stepRow}>
                  <StepNode status={step.status} colors={colors} />
                  <View
                    testID={`run-step-${step.node_id}`}
                    style={[
                      styles.stepCard,
                      skipped
                        ? [styles.skippedCard, { borderColor: colors.border }]
                        : {
                            backgroundColor: colors.surface,
                            borderColor: failed
                              ? colors.danger
                              : colors.cardBorder,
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
                            tone={
                              nodeMeta.kind === 'condition' ? 'muted' : 'info'
                            }
                          />
                        ) : null}
                        {branch ? (
                          <Badge
                            label={t(`history.branch.${branch}`)}
                            tone={branch === 'true' ? 'success' : 'danger'}
                          />
                        ) : null}
                      </View>
                      <StatusBadge
                        testID={`run-step-status-${step.node_id}`}
                        kind="step"
                        status={step.status}
                      />
                    </View>

                    <View style={styles.titleRow}>
                      {title?.service ? (
                        <ServiceBadge service={title.service} />
                      ) : nodeMeta?.kind === 'condition' ? (
                        <ConditionBadge />
                      ) : null}
                      <View style={styles.titleText}>
                        {title?.service ? (
                          <Text
                            style={[
                              styles.serviceLabel,
                              { color: colors.text },
                            ]}
                          >
                            {title.title}
                          </Text>
                        ) : null}
                        <Text
                          style={[
                            styles.stepNodeId,
                            { color: colors.textMuted },
                          ]}
                        >
                          {step.node_id}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.metaRow}>
                      <Text
                        style={[
                          styles.meta,
                          {
                            color:
                              failed && detail.status === 'DEAD'
                                ? colors.danger
                                : colors.textMuted,
                          },
                        ]}
                      >
                        {step.attempt > 0
                          ? t('history.attempt', { count: step.attempt })
                          : t('history.notExecuted')}
                      </Text>
                      {nextRetry ? (
                        <Text
                          style={[styles.meta, { color: colors.textMuted }]}
                        >
                          {t('history.nextRetryAt')}: {nextRetry}
                        </Text>
                      ) : null}
                      {stepStarted ? (
                        <Text
                          style={[styles.meta, { color: colors.textMuted }]}
                        >
                          {t('history.startedAt')}: {stepStarted}
                        </Text>
                      ) : null}
                      {stepFinished ? (
                        <Text
                          style={[styles.meta, { color: colors.textMuted }]}
                        >
                          {t('history.finishedAt')}: {stepFinished}
                        </Text>
                      ) : null}
                      {stepDuration ? (
                        <Text
                          style={[styles.meta, { color: colors.textMuted }]}
                        >
                          {t('history.duration')}: {stepDuration}
                        </Text>
                      ) : null}
                    </View>

                    {routed ? (
                      <Text style={[styles.note, { color: colors.text }]}>
                        {routed}
                      </Text>
                    ) : null}

                    {skipped ? (
                      <Text style={[styles.note, { color: colors.textMuted }]}>
                        {t(
                          anyFailed
                            ? 'history.skippedFailed'
                            : 'history.skippedBranch',
                        )}
                      </Text>
                    ) : null}

                    {step.error ? (
                      <StatusMessage
                        testID={`run-step-error-${step.node_id}`}
                        tone="error"
                        message={`${t('history.stepError')}: ${serverMessage(step.error)}`}
                      />
                    ) : null}

                    {!skipped ? (
                      <JsonBlock
                        testID={`run-step-output-${step.node_id}`}
                        title={t('history.output')}
                        context={t('history.stepNumber', { index: index + 1 })}
                        data={step.output}
                        emptyText={t('history.noOutput')}
                      />
                    ) : null}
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

const STEP_NODES: Record<
  RunStepStatus,
  {
    icon: LucideIcon | 'spinner';
    tone: 'success' | 'danger' | 'info' | 'muted';
  }
> = {
  SUCCEEDED: { icon: Check, tone: 'success' },
  FAILED: { icon: X, tone: 'danger' },
  RUNNING: { icon: 'spinner', tone: 'info' },
  PENDING: { icon: Clock, tone: 'muted' },
  SKIPPED: { icon: CircleMinus, tone: 'muted' },
};

/** The 24dp circle on the timeline spine. */
function StepNode({
  status,
  colors,
}: {
  status: RunStepStatus;
  colors: Colors;
}) {
  const { icon: Icon, tone } = STEP_NODES[status];
  const solid = tone === 'success' || tone === 'danger';
  const accent =
    tone === 'success'
      ? colors.success
      : tone === 'danger'
        ? colors.danger
        : tone === 'info'
          ? colors.info
          : colors.border;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.node,
        solid
          ? { backgroundColor: accent, borderColor: accent }
          : [
              { backgroundColor: colors.surface, borderColor: accent },
              tone === 'muted' && styles.dashed,
            ],
      ]}
    >
      {Icon === 'spinner' ? (
        <Spinner size={12} color={colors.info} />
      ) : (
        <Icon
          size={13}
          strokeWidth={2.5}
          color={solid ? colors.surface : colors.textMuted}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  summaryCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.sm + 4,
  },
  rowBetween: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  runIdBlock: { gap: 2 },
  label: { fontSize: fontSize.caption, fontFamily: fontFamily.medium },
  mono: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
  timingGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 1,
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  timingCell: {
    flexGrow: 1,
    flexBasis: '45%',
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm + 2,
    gap: 2,
  },
  timingValue: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  meta: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  note: { fontSize: fontSize.small, fontFamily: fontFamily.medium },
  stepsList: { gap: spacing.sm + 4 },
  spine: {
    position: 'absolute',
    left: 11,
    top: spacing.md,
    bottom: spacing.md,
    width: 2,
  },
  stepRow: { flexDirection: 'row', gap: spacing.sm + 2 },
  node: {
    width: 24,
    height: 24,
    marginTop: spacing.md,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  dashed: { borderStyle: 'dashed' },
  skippedCard: { borderStyle: 'dashed', backgroundColor: 'transparent' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titleText: { flex: 1, gap: 2 },
  serviceLabel: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  stepNodeId: { fontSize: fontSize.caption, fontFamily: fontFamily.mono },
});
