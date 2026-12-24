import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { About, UpstreamOutputOption } from '@area/shared';
import {
  CONDITION_OPERATORS,
  type ConditionOperator,
  type DraftCondition,
} from '@/features/builder/lib/workflowGraph';
import { Label } from '@/shared/ui/label';
import { StepCard, StepIconButton } from './StepCard';
import { StepErrorAlert } from './StepErrorAlert';
import { VariableTokenInput } from './VariableTokenInput';

export function ConditionStepCard({
  about,
  condition,
  heading,
  upstreamOutputs,
  stepLabels,
  problems,
  fieldErrors,
  expanded,
  onToggle,
  onChange,
  onRemove,
}: {
  about: About;
  condition: DraftCondition;
  heading: string;
  upstreamOutputs: ReadonlyArray<UpstreamOutputOption>;
  stepLabels: Readonly<Record<string, string>>;
  problems?: ReadonlyArray<string>;
  fieldErrors?: Record<string, string[]>;
  expanded: boolean;
  onToggle: () => void;
  onChange: (next: DraftCondition) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  // Ids carry the node id, since a workflow may hold several conditions.
  const fieldId = (name: string) => `${condition.id}-${name}`;
  const operator = t(`builder.condition.operators.${condition.op}`);
  const rule =
    condition.left || condition.right
      ? `${condition.left || '…'} ${condition.op} ${condition.right || '…'}`
      : undefined;

  const operand = (side: 'left' | 'right') => {
    const errors = fieldErrors?.[side] ?? [];
    const label = t(
      side === 'left'
        ? 'builder.condition.leftLabel'
        : 'builder.condition.rightLabel',
    );
    return (
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={fieldId(side)}>{label}</Label>
        <VariableTokenInput
          id={fieldId(side)}
          value={condition[side]}
          onChange={value => onChange({ ...condition, [side]: value })}
          invalid={errors.length > 0}
          describedBy={
            errors.length > 0
              ? `${fieldId(`${side}-desc`)} step-error-${condition.id}`
              : fieldId(`${side}-desc`)
          }
          fieldLabel={label}
          about={about}
          upstreamOutputs={upstreamOutputs}
          stepLabels={stepLabels}
        />
        <p
          id={fieldId(`${side}-desc`)}
          className="text-xs text-muted-foreground"
        >
          {t(
            side === 'left'
              ? 'builder.condition.leftDescription'
              : 'builder.condition.rightDescription',
            { example: '{{ trigger.key }}' },
          )}
        </p>
      </div>
    );
  };

  return (
    <StepCard
      nodeId={condition.id}
      title={heading}
      tone="condition"
      summary={rule}
      preview={rule ? undefined : operator}
      problemCount={problems?.length ?? 0}
      expanded={expanded}
      onToggle={onToggle}
      actions={
        <StepIconButton
          label={`${t('builder.condition.remove')} ${heading}`}
          danger
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" />
        </StepIconButton>
      }
    >
      <StepErrorAlert
        nodeId={condition.id}
        stepLabel={heading}
        problems={problems}
      />

      <p className="text-sm text-muted-foreground">
        {t('builder.condition.description')}{' '}
        <code className="font-mono text-xs">{condition.id}</code>
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_minmax(0,1fr)]">
        {operand('left')}
        <div className="space-y-1.5">
          <Label htmlFor={fieldId('op')}>
            {t('builder.condition.opLabel')}
          </Label>
          <select
            id={fieldId('op')}
            value={condition.op}
            onChange={e =>
              onChange({
                ...condition,
                op: e.target.value as ConditionOperator,
              })
            }
            className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
          >
            {CONDITION_OPERATORS.map(op => (
              <option key={op} value={op}>
                {t(`builder.condition.operators.${op}`)}
              </option>
            ))}
          </select>
        </div>
        {operand('right')}
      </div>
    </StepCard>
  );
}
