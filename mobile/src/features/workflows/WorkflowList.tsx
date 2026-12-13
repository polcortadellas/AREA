import {
  computeWorkflowStats,
  filterWorkflows,
  formatServiceList,
  type WorkflowStatusFilter,
  type WorkflowSummary,
} from '@area/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, type QueryState } from '../../api';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import {
  fontFamily,
  fontSize,
  minTouchTarget,
  spacing,
  useTheme,
} from '../../theme/theme';

export type { WorkflowSummary };

type WorkflowListProps = {
  state: QueryState<WorkflowSummary[]>;
  onRetry: () => void;
  onToggle: (workflow: WorkflowSummary) => Promise<boolean>;
  onSelectWorkflow?: (workflow: WorkflowSummary) => void;
  onOpenServices?: () => void;
  unlinkedByWorkflowId?: ReadonlyMap<string, string[]>;
};

type FeedbackState = {
  tone: 'success' | 'error';
  message: string;
} | null;

const FILTER_OPTIONS: ReadonlyArray<WorkflowStatusFilter> = [
  'all',
  'active',
  'paused',
];

/**
 * Interactive list of the user's workflows with active/pause toggles, status
 * filtering, unlinked-service warnings, and navigation to workflow history.
 */
export function WorkflowList({
  state,
  onRetry,
  onToggle,
  onSelectWorkflow,
  onOpenServices,
  unlinkedByWorkflowId,
}: WorkflowListProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<WorkflowStatusFilter>('all');
  const [togglingIds, setTogglingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const workflows = useMemo(
    () => (state.status === 'loaded' ? state.data : []),
    [state],
  );
  const stats = useMemo(() => computeWorkflowStats(workflows), [workflows]);
  const filteredWorkflows = useMemo(
    () => filterWorkflows(workflows, { status: filter }),
    [workflows, filter],
  );

  const filterLabel = (option: WorkflowStatusFilter) => {
    switch (option) {
      case 'all':
        return t('workflows.filters.allCount', { count: stats.total });
      case 'active':
        return t('workflows.filters.activeCount', { count: stats.active });
      case 'paused':
        return t('workflows.filters.pausedCount', { count: stats.paused });
    }
  };

  const handleToggle = async (workflow: WorkflowSummary) => {
    setFeedback(null);
    setTogglingIds(prev => new Set(prev).add(workflow.id));
    const nextEnabled = !workflow.enabled;
    const ok = await onToggle(workflow);
    setTogglingIds(prev => {
      const next = new Set(prev);
      next.delete(workflow.id);
      return next;
    });
    if (ok) {
      setFeedback({
        tone: 'success',
        message: t(
          nextEnabled
            ? 'workflows.resumedFeedback'
            : 'workflows.pausedFeedback',
          { name: workflow.name },
        ),
      });
    } else {
      setFeedback({
        tone: 'error',
        message: t('workflows.toggleFailed', { name: workflow.name }),
      });
    }
  };

  return (
    <View style={styles.section}>
      <Heading>{t('workflows.title')}</Heading>

      {feedback ? (
        <StatusMessage
          testID="workflows-feedback"
          tone={feedback.tone}
          message={feedback.message}
        />
      ) : null}

      {state.status === 'loading' ? (
        <StatusMessage
          testID="workflows-loading"
          tone="info"
          message={t('workflows.loading')}
        />
      ) : state.status === 'error' ? (
        <>
          <StatusMessage
            testID="workflows-error"
            tone="error"
            message={`${t('workflows.loadFailed')} ${requestFailureMessage(t, state.failure)}`}
          />
          <Button
            variant="secondary"
            label={t('workflows.retry')}
            onPress={onRetry}
          />
        </>
      ) : workflows.length === 0 ? (
        <Body muted testID="workflows-empty">
          {t('workflows.empty')}
        </Body>
      ) : (
        <>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t('workflows.filters.label')}
            style={styles.filters}
          >
            {FILTER_OPTIONS.map(option => {
              const selected = filter === option;
              return (
                <Pressable
                  key={option}
                  testID={`workflows-filter-${option}`}
                  onPress={() => setFilter(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={[
                    styles.filterChip,
                    selected
                      ? {
                          backgroundColor: colors.primary,
                          borderColor: colors.primary,
                        }
                      : {
                          backgroundColor: colors.surface,
                          borderColor: colors.cardBorder,
                        },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: selected ? colors.onPrimary : colors.text },
                    ]}
                  >
                    {filterLabel(option)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {filteredWorkflows.length === 0 ? (
            <Body muted testID="workflows-empty-filtered">
              {t('workflows.emptyFiltered')}
            </Body>
          ) : (
            <View
              testID="workflows-list"
              accessibilityRole="list"
              style={styles.list}
            >
              {filteredWorkflows.map(workflow => (
                <WorkflowRow
                  key={workflow.id}
                  workflow={workflow}
                  toggling={togglingIds.has(workflow.id)}
                  unlinkedServices={unlinkedByWorkflowId?.get(workflow.id)}
                  onToggle={() => handleToggle(workflow)}
                  onSelect={
                    onSelectWorkflow
                      ? () => onSelectWorkflow(workflow)
                      : undefined
                  }
                  onOpenServices={onOpenServices}
                />
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

function WorkflowRow({
  workflow,
  toggling,
  unlinkedServices,
  onToggle,
  onSelect,
  onOpenServices,
}: {
  workflow: WorkflowSummary;
  toggling: boolean;
  unlinkedServices?: ReadonlyArray<string>;
  onToggle: () => void;
  onSelect?: () => void;
  onOpenServices?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const stateLabel = t(
    workflow.enabled ? 'workflows.active' : 'workflows.paused',
  );
  const hasUnlinked = (unlinkedServices?.length ?? 0) > 0;
  const formattedUnlinked = hasUnlinked
    ? formatServiceList(
        unlinkedServices!,
        t('workflows.unlinkedWarning.conjunction'),
      )
    : '';

  return (
    <View
      testID={`workflow-${workflow.id}`}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.cardBorder },
      ]}
    >
      <View style={styles.rowHeader}>
        <Pressable
          testID={`workflow-open-${workflow.id}`}
          onPress={onSelect}
          disabled={!onSelect}
          accessibilityRole={onSelect ? 'button' : 'text'}
          accessibilityLabel={t('workflows.itemLabel', {
            name: workflow.name,
            state: stateLabel,
          })}
          accessibilityHint={onSelect ? t('workflows.openHint') : undefined}
          style={styles.titleButton}
        >
          <Body style={styles.name}>{workflow.name}</Body>
          <View style={styles.badgeRow}>
            <Badge
              label={stateLabel}
              tone={workflow.enabled ? 'success' : 'muted'}
            />
          </View>
        </Pressable>

        <View style={styles.switchWrapper}>
          <Switch
            testID={`workflow-toggle-${workflow.id}`}
            value={workflow.enabled}
            disabled={toggling}
            onValueChange={onToggle}
            accessibilityLabel={t('workflows.toggleLabel', {
              name: workflow.name,
            })}
            trackColor={{ false: colors.cardBorder, true: colors.primary }}
            thumbColor={colors.onPrimary}
          />
        </View>
      </View>

      {!workflow.enabled ? (
        <Text style={[styles.pausedNotice, { color: colors.textMuted }]}>
          {t('workflows.pausedNotice')}
        </Text>
      ) : null}

      {hasUnlinked ? (
        <View
          testID={`workflow-unlinked-${workflow.id}`}
          style={[
            styles.warningBox,
            {
              backgroundColor: colors.warningSoft,
              borderLeftColor: colors.warning,
            },
          ]}
        >
          <Text style={[styles.warningText, { color: colors.warning }]}>
            {t('workflows.unlinkedWarning.message', {
              count: unlinkedServices!.length,
              services: formattedUnlinked,
            })}
          </Text>
          {onOpenServices ? (
            <Pressable
              onPress={onOpenServices}
              accessibilityRole="button"
              style={styles.warningAction}
            >
              <Text style={[styles.warningLink, { color: colors.primary }]}>
                {t('workflows.unlinkedWarning.viewServices')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm + 4 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  filterChip: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterText: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  list: { gap: spacing.sm + 2 },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.sm,
    elevation: 1,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  titleButton: {
    flex: 1,
    minHeight: minTouchTarget,
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  name: { fontFamily: fontFamily.semibold },
  badgeRow: { flexDirection: 'row', alignItems: 'center' },
  switchWrapper: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausedNotice: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  warningBox: {
    borderLeftWidth: 3,
    borderRadius: 8,
    padding: spacing.sm + 2,
    gap: spacing.xs,
  },
  warningText: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  warningAction: {
    minHeight: minTouchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  warningLink: {
    fontSize: fontSize.small,
    fontFamily: fontFamily.semibold,
    textDecorationLine: 'underline',
  },
});
