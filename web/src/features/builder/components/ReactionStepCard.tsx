import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  findNodeByType,
  findServiceByName,
  nodeTitle,
  reactionServices,
  type UpstreamOutputOption,
} from '@area/shared';
import type { DraftReaction } from '@/features/builder/lib/workflowGraph';
import type { About } from '@area/shared';
import { configPreview } from '../lib/preview';
import { DeclaredOutputsList, NodeFieldsForm } from './NodeFieldsForm';
import { StepCard, StepIconButton, type StepTone } from './StepCard';
import { StepErrorAlert } from './StepErrorAlert';
import { StepSelects } from './StepSelects';
import { useLanguage } from '@/shared/i18n/useLanguage';

export function ReactionStepCard({
  about,
  reaction,
  stepTitle,
  tone,
  upstreamOutputs,
  stepLabels,
  problems,
  fieldErrors,
  expanded,
  onToggle,
  canMoveUp,
  canMoveDown,
  canRemove,
  moveTargets = [],
  onMoveTo,
  onServiceChange,
  onReactionChange,
  onConfigChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  about: About;
  reaction: DraftReaction;
  stepTitle: string;
  tone: StepTone;
  upstreamOutputs: ReadonlyArray<UpstreamOutputOption>;
  stepLabels: Readonly<Record<string, string>>;
  problems?: ReadonlyArray<string>;
  fieldErrors?: Record<string, string[]>;
  expanded: boolean;
  onToggle: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  moveTargets?: ReadonlyArray<{ value: string; label: string }>;
  onMoveTo?: (value: string) => void;
  onServiceChange: (serviceName: string) => void;
  onReactionChange: (reactionType: string) => void;
  onConfigChange: (key: string, value: string | boolean) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const availableServices = reactionServices(about);
  const selectedService =
    findServiceByName(about, reaction.service) ?? availableServices[0];
  const selectedReaction =
    findNodeByType(about, 'reaction', reaction.type) ??
    selectedService?.reactions[0];
  const { service, title: summary } = nodeTitle(
    about,
    {
      kind: 'reaction',
      type: reaction.type,
    },
    language,
  );
  const moveUpLabel = `${t('builder.reactions.moveUp')} ${stepTitle}`;
  const moveDownLabel = `${t('builder.reactions.moveDown')} ${stepTitle}`;
  const removeLabel = `${t('builder.reactions.remove')} ${stepTitle}`;
  const moveToLabel = t('builder.reactions.moveToLabel', { step: stepTitle });

  return (
    <StepCard
      nodeId={reaction.id}
      title={stepTitle}
      tone={tone}
      service={service ?? reaction.service}
      summary={summary}
      preview={configPreview(reaction.config)}
      problemCount={problems?.length ?? 0}
      expanded={expanded}
      onToggle={onToggle}
      actions={
        <>
          <StepIconButton
            label={moveUpLabel}
            disabled={!canMoveUp}
            onClick={onMoveUp}
          >
            <ArrowUp aria-hidden="true" />
          </StepIconButton>
          <StepIconButton
            label={moveDownLabel}
            disabled={!canMoveDown}
            onClick={onMoveDown}
          >
            <ArrowDown aria-hidden="true" />
          </StepIconButton>
          {moveTargets.length > 0 && onMoveTo && (
            <select
              aria-label={moveToLabel}
              title={moveToLabel}
              value=""
              onChange={e => {
                if (e.target.value) onMoveTo(e.target.value);
              }}
              className="h-8 max-w-36 rounded-md border border-input bg-card px-2 text-xs text-foreground"
            >
              <option value="">{t('builder.reactions.moveTo')}</option>
              {moveTargets.map(target => (
                <option key={target.value} value={target.value}>
                  {target.label}
                </option>
              ))}
            </select>
          )}
          <StepIconButton
            label={removeLabel}
            disabled={!canRemove}
            danger
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </StepIconButton>
        </>
      }
    >
      <StepErrorAlert
        nodeId={reaction.id}
        stepLabel={stepTitle}
        problems={problems}
      />

      <p className="font-mono text-xs text-muted-foreground">
        {t('builder.nodeIdLabel', { id: reaction.id })}
      </p>

      <StepSelects
        idPrefix={reaction.id}
        services={availableServices}
        selectedService={selectedService}
        nodes={selectedService?.reactions ?? []}
        selectedNode={selectedReaction}
        nodeLabel={t('builder.reactions.reactionLabel')}
        onServiceChange={onServiceChange}
        onNodeChange={onReactionChange}
      />

      <NodeFieldsForm
        nodeId={reaction.id}
        inputs={selectedReaction?.inputs ?? []}
        values={reaction.config}
        fieldErrors={fieldErrors}
        about={about}
        upstreamOutputs={upstreamOutputs}
        stepLabels={stepLabels}
        onChange={onConfigChange}
      />

      <DeclaredOutputsList
        referencePrefix={reaction.id}
        outputs={selectedReaction?.outputs ?? []}
      />
    </StepCard>
  );
}
