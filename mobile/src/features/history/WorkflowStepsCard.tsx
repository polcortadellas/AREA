import {
  findNodeDefinition,
  nodeTitle,
  orderWorkflowNodes,
  type About,
  type Workflow,
} from '@area/shared';
import { Info } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '../../components/Badge';
import { Collapsible } from '../../components/Collapsible';
import { ConditionBadge, ServiceBadge } from '../../components/ServiceBadge';
import { Body } from '../../components/Typography';
import {
  fontFamily,
  fontSize,
  radius,
  spacing,
  useTheme,
} from '../../theme/theme';
import { useLanguage } from '../../i18n';
import { SelectableText } from '../../components/SelectableText';

type WorkflowStepsCardProps = {
  workflow: Workflow;
  about?: About;
};

const formatValue = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value);

/**
 * Read-only step cards for a workflow's trigger, conditions and reactions,
 * named from `/about.json`.
 */
export function WorkflowStepsCard({ workflow, about }: WorkflowStepsCardProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { colors } = useTheme();
  const ordered = orderWorkflowNodes(workflow.nodes, workflow.edges);

  return (
    <View style={styles.section} testID="workflow-steps">
      {ordered.length === 0 ? (
        <Body muted>{t('history.emptySteps')}</Body>
      ) : (
        <View accessibilityRole="list" style={styles.list}>
          {ordered.map(({ node, branch }, index) => {
            const match = findNodeDefinition(about, node);
            const title = nodeTitle(about, node, language);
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
                    tone={node.kind === 'condition' ? 'muted' : 'info'}
                  />
                  {branch ? (
                    <Badge
                      label={t(`history.branch.${branch}`)}
                      tone={branch === 'true' ? 'success' : 'danger'}
                    />
                  ) : null}
                </View>

                <View style={styles.titleRow}>
                  {title.service ? (
                    <ServiceBadge service={title.service} />
                  ) : node.kind === 'condition' ? (
                    <ConditionBadge />
                  ) : null}
                  <View style={styles.titleText}>
                    {title.service ? (
                      <Text style={[styles.title, { color: colors.text }]}>
                        {title.title}
                      </Text>
                    ) : null}
                    <Text style={[styles.nodeId, { color: colors.textMuted }]}>
                      {node.id}
                    </Text>
                  </View>
                </View>

                {match?.nodeDef.description ? (
                  <Text style={[styles.meta, { color: colors.textMuted }]}>
                    {match.nodeDef.description}
                  </Text>
                ) : null}

                {configEntries.length > 0 ? (
                  <Collapsible
                    testID={`workflow-step-config-${node.id}`}
                    title={t('history.configHeading')}
                    context={t('history.stepNumber', { index: index + 1 })}
                    meta={t('common.fieldCount', {
                      count: configEntries.length,
                    })}
                  >
                    {configEntries.map(([key, value]) => (
                      <View key={key} style={styles.configRow}>
                        <Text
                          style={[
                            styles.configKey,
                            { color: colors.textMuted },
                          ]}
                        >
                          {key}
                        </Text>
                        <SelectableText
                          style={[styles.configValue, { color: colors.text }]}
                        >
                          {formatValue(value)}
                        </SelectableText>
                      </View>
                    ))}
                  </Collapsible>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.footer}>
        <Info size={16} color={colors.textMuted} />
        <Text
          style={[styles.meta, styles.footerText, { color: colors.textMuted }]}
        >
          {t('history.editOnWeb')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm + 4 },
  list: { gap: spacing.sm + 4 },
  card: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titleText: { flex: 1, gap: 2 },
  title: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  nodeId: { fontSize: fontSize.caption, fontFamily: fontFamily.mono },
  meta: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  configRow: { gap: 2 },
  configKey: { fontSize: fontSize.caption, fontFamily: fontFamily.medium },
  configValue: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  footerText: { flex: 1 },
});
