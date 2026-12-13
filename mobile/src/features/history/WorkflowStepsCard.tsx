import {
  findNodeDefinition,
  orderWorkflowNodes,
  type About,
  type Workflow,
} from '@area/shared';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '../../components/Badge';
import { Body, Heading } from '../../components/Typography';
import { fontFamily, fontSize, spacing, useTheme } from '../../theme/theme';

type WorkflowStepsCardProps = {
  workflow: Workflow;
  about?: About;
};

/**
 * Read-only visualizer of a workflow's trigger, conditions, and reactions,
 * dynamically enriched with service and node metadata from `/about.json`.
 */
export function WorkflowStepsCard({ workflow, about }: WorkflowStepsCardProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const ordered = orderWorkflowNodes(workflow.nodes, workflow.edges);

  return (
    <View style={styles.section} testID="workflow-steps">
      <Heading>{t('history.stepsHeading')}</Heading>
      {ordered.length === 0 ? (
        <Body muted>{t('history.emptySteps')}</Body>
      ) : (
        <View accessibilityRole="list" style={styles.list}>
          {ordered.map(({ node, branch }, index) => {
            const match = findNodeDefinition(about, node);
            const configEntries = Object.entries(node.config ?? {});

            return (
              <View
                key={node.id}
                testID={`workflow-step-${node.id}`}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                <View style={styles.badges}>
                  <Badge
                    label={t('history.stepNumber', { index: index + 1 })}
                    tone="muted"
                  />
                  <Badge
                    label={t(`history.nodeKind.${node.kind}`)}
                    tone={
                      node.kind === 'trigger'
                        ? 'info'
                        : node.kind === 'condition'
                          ? 'warning'
                          : 'success'
                    }
                  />
                  {branch ? (
                    <Badge
                      label={t(`history.branch.${branch}`)}
                      tone={branch === 'true' ? 'success' : 'muted'}
                    />
                  ) : null}
                </View>

                <View style={styles.titleBlock}>
                  {match ? (
                    <Text style={[styles.serviceLabel, { color: colors.text }]}>
                      {match.service.name} · {match.nodeDef.name}
                    </Text>
                  ) : null}
                  <Text style={[styles.nodeId, { color: colors.text }]}>
                    {node.id}
                    {node.type && node.type !== node.id
                      ? ` (${node.type})`
                      : ''}
                  </Text>
                  {match?.nodeDef.description ? (
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {match.nodeDef.description}
                    </Text>
                  ) : null}
                </View>

                {configEntries.length > 0 ? (
                  <View
                    style={[
                      styles.configBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.cardBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.configTitle, { color: colors.text }]}>
                      {t('history.configHeading')}
                    </Text>
                    {configEntries.map(([key, value]) => (
                      <Text
                        key={key}
                        style={[styles.configRow, { color: colors.textMuted }]}
                      >
                        {key}: {String(value)}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  list: { gap: spacing.sm },
  card: {
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.sm,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  titleBlock: { gap: spacing.xs },
  serviceLabel: {
    fontSize: fontSize.body,
    fontFamily: fontFamily.semibold,
    textTransform: 'capitalize',
  },
  nodeId: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
  meta: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  configBox: {
    borderWidth: 1,
    borderRadius: 6,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  configTitle: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  configRow: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
});
