import {
  computeWorkflowStats,
  filterWorkflows,
  formatServiceList,
  serviceDisplayName,
  type WorkflowStatusFilter,
  type WorkflowSummary,
} from '@area/shared';
import { useMemo, useState } from 'react';
import { Check, ChevronRight, Search, X } from 'lucide-react-native';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, type QueryState } from '../../api';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/StatusBadge';
import { StatusMessage } from '../../components/StatusMessage';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { Body } from '../../components/Typography';
import {
  fontFamily,
  fontSize,
  memphis,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '../../theme/theme';
import { useLanguage } from '../../i18n';

export type { WorkflowSummary };

type WorkflowListProps = {
  state: QueryState<WorkflowSummary[]>;
  onRetry: () => void;
  onToggle: (workflow: WorkflowSummary) => Promise<boolean>;
  onSelectWorkflow?: (workflow: WorkflowSummary) => void;
  onOpenServices?: () => void;
  unlinkedByWorkflowId?: ReadonlyMap<string, string[]>;
};

// An i18n key, not text, so a message on screen follows a language switch.
type FeedbackState = {
  tone: 'success' | 'error';
  key:
    | 'workflows.resumedFeedback'
    | 'workflows.pausedFeedback'
    | 'workflows.toggleFailed';
  name: string;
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
  const [query, setQuery] = useState('');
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
    () => filterWorkflows(workflows, { status: filter, query }),
    [workflows, filter, query],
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
        key: nextEnabled
          ? 'workflows.resumedFeedback'
          : 'workflows.pausedFeedback',
        name: workflow.name,
      });
    } else {
      setFeedback({
        tone: 'error',
        key: 'workflows.toggleFailed',
        name: workflow.name,
      });
    }
  };

  return (
    <View style={styles.section}>
      {feedback ? (
        <StatusMessage
          testID="workflows-feedback"
          tone={feedback.tone}
          message={t(feedback.key, { name: feedback.name })}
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
            style={[
              styles.search,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Search size={20} color={colors.textMuted} />
            <TextInput
              testID="workflows-search"
              value={query}
              onChangeText={setQuery}
              // Also the accessible name: an accessibilityLabel would hide the text.
              placeholder={t('workflows.searchLabel')}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.searchInput, { color: colors.text }]}
            />
            {query ? (
              <Pressable
                testID="workflows-search-clear"
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel={t('workflows.clearSearch')}
                style={styles.clearButton}
              >
                <X size={20} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="radiogroup"
            accessibilityLabel={t('workflows.filters.label')}
            contentContainerStyle={styles.filters}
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
                    selected && styles.filterChipSelected,
                    // Selected: a lime fill (onPrimary on it) and a check.
                    selected
                      ? {
                          backgroundColor: colors.primary,
                          borderColor: colors.primaryEdge,
                        }
                      : {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                  ]}
                >
                  {selected ? (
                    <Check size={16} color={colors.onPrimary} strokeWidth={3} />
                  ) : null}
                  <Text
                    style={[
                      styles.filterText,
                      { color: selected ? colors.onPrimary : colors.text },
                      selected && styles.filterTextSelected,
                    ]}
                  >
                    {filterLabel(option)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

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
  const language = useLanguage();
  const { colors } = useTheme();
  const stateLabel = t(
    workflow.enabled ? 'workflows.active' : 'workflows.paused',
  );
  const hasUnlinked = (unlinkedServices?.length ?? 0) > 0;
  const formattedUnlinked = hasUnlinked
    ? formatServiceList(
        unlinkedServices!.map(service => serviceDisplayName(service, language)),
        t('workflows.unlinkedWarning.conjunction'),
      )
    : '';

  return (
    <View
      testID={`workflow-${workflow.id}`}
      style={[
        styles.card,
        {
          backgroundColor: workflow.enabled
            ? colors.surface
            : colors.surfaceMuted,
          borderColor: colors.inkStrong,
        },
      ]}
    >
      {/* Colour stripe: lime when active, yellow when paused. */}
      <View
        style={[
          styles.stripe,
          {
            backgroundColor: workflow.enabled ? memphis.lime : memphis.yellow,
            borderRightColor: colors.inkStrong,
          },
        ]}
      />
      <View style={styles.cardBody}>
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
            style={({ pressed }) => [
              styles.mainArea,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.mainText}>
              <Text style={[styles.name, { color: colors.text }]}>
                {workflow.name}
              </Text>
              <View style={styles.badgeRow}>
                <StatusBadge
                  kind="workflow"
                  status={workflow.enabled ? 'active' : 'paused'}
                />
                {!workflow.enabled ? (
                  <Text style={[styles.meta, { color: colors.textMuted }]}>
                    {t('workflows.noNewRuns')}
                  </Text>
                ) : null}
              </View>
            </View>
            {onSelect ? (
              <ChevronRight size={20} color={colors.textMuted} />
            ) : null}
          </Pressable>

          <ToggleSwitch
            testID={`workflow-toggle-${workflow.id}`}
            checked={workflow.enabled}
            pending={toggling}
            onCheckedChange={onToggle}
            label={t('workflows.toggleLabel', { name: workflow.name })}
          />
        </View>

        {hasUnlinked ? (
          <View
            testID={`workflow-unlinked-${workflow.id}`}
            style={styles.unlinkedWrap}
          >
            <View
              style={[
                styles.unlinkedStrip,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.warning,
                  boxShadow: `4px 4px 0px ${colors.warning}`,
                },
              ]}
            >
              {/* Its own stop, or TalkBack reads it before the workflow's name. */}
              <Text
                accessible
                style={[styles.warningText, { color: colors.text }]}
              >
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
                  <Text style={[styles.warningLink, { color: colors.warning }]}>
                    {t('workflows.unlinkedWarning.viewServices')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm + 4 },
  search: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.full,
  },
  searchInput: {
    flex: 1,
    minHeight: minTouchTarget,
    fontSize: fontSize.body,
    fontFamily: fontFamily.regular,
    paddingVertical: 0,
  },
  clearButton: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: { flexDirection: 'row', gap: spacing.sm },
  filterChip: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  filterText: { fontSize: fontSize.small, fontFamily: fontFamily.medium },
  filterChipSelected: { borderWidth: 2 },
  filterTextSelected: { fontFamily: fontFamily.semibold },
  list: { gap: spacing.sm + 4 },
  card: {
    flexDirection: 'row',
    borderWidth: 2,
    borderRadius: 16,
    overflow: 'hidden',
  },
  stripe: { width: 12, borderRightWidth: 2 },
  cardBody: { flex: 1, minWidth: 0 },
  unlinkedWrap: { paddingHorizontal: 12, paddingBottom: 12 },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.sm,
  },
  mainArea: {
    flex: 1,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 4,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
  },
  mainText: { flex: 1, gap: spacing.xs + 2 },
  name: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  meta: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  unlinkedStrip: {
    borderWidth: 2,
    borderRadius: radius.md,
    paddingLeft: 12,
    paddingRight: spacing.sm,
    paddingTop: spacing.sm,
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
  pressed: { opacity: 0.7 },
});
