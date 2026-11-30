import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, type QueryState } from '../../api';
import { Button } from '../../components/Button';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import { fontSize, spacing, useTheme } from '../../theme/theme';

/** Item of `GET /workflows` (OpenAPI `WorkflowSummary`). */
export type WorkflowSummary = {
  id: string;
  name: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
};

type WorkflowListProps = {
  state: QueryState<WorkflowSummary[]>;
  onRetry: () => void;
};

/** Read-only list of the user's workflows with their active state. */
export function WorkflowList({ state, onRetry }: WorkflowListProps) {
  const { t } = useTranslation();

  return (
    <View style={styles.section}>
      <Heading>{t('workflows.title')}</Heading>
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
      ) : state.data.length === 0 ? (
        <Body muted testID="workflows-empty">
          {t('workflows.empty')}
        </Body>
      ) : (
        <View
          testID="workflows-list"
          accessibilityRole="list"
          style={styles.list}
        >
          {state.data.map(workflow => (
            <WorkflowRow key={workflow.id} workflow={workflow} />
          ))}
        </View>
      )}
    </View>
  );
}

function WorkflowRow({ workflow }: { workflow: WorkflowSummary }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const stateLabel = t(
    workflow.enabled ? 'workflows.active' : 'workflows.paused',
  );
  const stateColor = workflow.enabled ? colors.success : colors.textMuted;

  return (
    <View
      testID={`workflow-${workflow.id}`}
      accessible
      accessibilityLabel={t('workflows.itemLabel', {
        name: workflow.name,
        state: stateLabel,
      })}
      style={[styles.row, { backgroundColor: colors.surface }]}
    >
      <Body style={styles.name}>{workflow.name}</Body>
      <View style={[styles.badge, { borderColor: stateColor }]}>
        <Text style={[styles.badgeText, { color: stateColor }]}>
          {stateLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 8,
  },
  name: { flex: 1, fontWeight: '600' },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  badgeText: { fontSize: fontSize.small, fontWeight: '600' },
});
