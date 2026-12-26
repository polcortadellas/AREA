import { useTranslation } from 'react-i18next';

import {
  findNodeByType,
  findServiceByName,
  nodeTitle,
  triggerServices,
} from '@area/shared';
import type { DraftTrigger } from '@/features/builder/lib/workflowGraph';
import type { About } from '@area/shared';
import { configPreview } from '../lib/preview';
import { DeclaredOutputsList, NodeFieldsForm } from './NodeFieldsForm';
import { StepCard } from './StepCard';
import { StepErrorAlert } from './StepErrorAlert';
import { StepSelects } from './StepSelects';
import { useLanguage } from '@/shared/i18n/useLanguage';

export function TriggerStepCard({
  about,
  trigger,
  problems,
  fieldErrors,
  expanded,
  onToggle,
  onServiceChange,
  onActionChange,
  onConfigChange,
}: {
  about: About;
  trigger: DraftTrigger;
  problems?: ReadonlyArray<string>;
  fieldErrors?: Record<string, string[]>;
  expanded: boolean;
  onToggle: () => void;
  onServiceChange: (serviceName: string) => void;
  onActionChange: (actionType: string) => void;
  onConfigChange: (key: string, value: string | boolean) => void;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const availableServices = triggerServices(about);
  const selectedService =
    findServiceByName(about, trigger.service) ?? availableServices[0];
  const selectedAction =
    findNodeByType(about, 'trigger', trigger.type) ??
    selectedService?.actions[0];
  const title = t('builder.trigger.heading');
  const { service, title: summary } = nodeTitle(
    about,
    {
      kind: 'trigger',
      type: trigger.type,
    },
    language,
  );

  return (
    <StepCard
      nodeId={trigger.id}
      title={title}
      tone="trigger"
      service={service ?? trigger.service}
      summary={summary}
      preview={configPreview(trigger.config)}
      problemCount={problems?.length ?? 0}
      expanded={expanded}
      onToggle={onToggle}
    >
      <StepErrorAlert
        nodeId={trigger.id}
        stepLabel={title}
        problems={problems}
      />

      <StepSelects
        idPrefix="trigger"
        services={availableServices}
        selectedService={selectedService}
        nodes={selectedService?.actions ?? []}
        selectedNode={selectedAction}
        nodeLabel={t('builder.trigger.actionLabel')}
        onServiceChange={onServiceChange}
        onNodeChange={onActionChange}
      />

      <NodeFieldsForm
        nodeId={trigger.id}
        inputs={selectedAction?.inputs ?? []}
        values={trigger.config}
        fieldErrors={fieldErrors}
        onChange={onConfigChange}
      />

      <DeclaredOutputsList
        referencePrefix="trigger"
        outputs={selectedAction?.outputs ?? []}
      />
    </StepCard>
  );
}
