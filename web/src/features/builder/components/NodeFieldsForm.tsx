import { useTranslation } from 'react-i18next';

import {
  fieldLabel,
  type About,
  type UpstreamOutputOption,
} from '@area/shared';
import type { DraftConfig } from '@/features/builder/lib/workflowGraph';
import type { Field } from '@area/shared';
import { CircleAlert } from 'lucide-react';
import { ToggleSwitch } from '@/shared/ui/toggle-switch';
import { VariableTokenInput } from './VariableTokenInput';
import { useLanguage } from '@/shared/i18n/useLanguage';
import { useServerMessage } from '@/shared/i18n/useServerMessage';

const MULTILINE_KEYS = new Set(['body', 'content', 'message']);

function FieldLabel({ htmlFor, field }: { htmlFor: string; field: Field }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <span className="inline-flex items-center gap-1.5">
        <label htmlFor={htmlFor} className="text-[13px] font-medium">
          {fieldLabel(field.key, language)}
        </label>
        {field.required ? (
          <span aria-hidden="true" className="font-semibold text-destructive">
            *
          </span>
        ) : (
          <span className="rounded-sm bg-muted px-1.5 text-[11px] text-muted-foreground">
            {t('builder.optionalField')}
          </span>
        )}
        {field.required && (
          <span className="sr-only">{t('builder.requiredField')}</span>
        )}
      </span>
      <code className="font-mono text-xs text-muted-foreground">
        {field.key}
      </code>
    </div>
  );
}

export function NodeFieldsForm({
  nodeId,
  inputs,
  values,
  fieldErrors,
  about,
  upstreamOutputs = [],
  stepLabels,
  onChange,
}: {
  nodeId: string;
  inputs: ReadonlyArray<Field>;
  values: DraftConfig;
  fieldErrors?: Record<string, string[]>;
  about?: About;
  upstreamOutputs?: ReadonlyArray<UpstreamOutputOption>;
  stepLabels?: Readonly<Record<string, string>>;
  onChange: (key: string, value: string | boolean) => void;
}) {
  const { t } = useTranslation();
  const serverMessage = useServerMessage();
  const language = useLanguage();

  if (inputs.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('builder.reactions.noInputs')}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {inputs.map(field => {
        const controlId = `${nodeId}-field-${field.key}`;
        const descId = `${controlId}-desc`;
        const errorId = `${controlId}-error`;
        const errors = fieldErrors?.[field.key] ?? [];
        const hasError = errors.length > 0;
        const describedBy = hasError ? `${errorId} ${descId}` : descId;
        const label = fieldLabel(field.key, language);

        const error = hasError && (
          <p
            id={errorId}
            className="flex items-start gap-1.5 text-sm text-destructive"
          >
            <CircleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            {serverMessage(errors[0])}
          </p>
        );

        if (field.type === 'boolean') {
          return (
            <div key={field.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <FieldLabel htmlFor={controlId} field={field} />
                <ToggleSwitch
                  id={controlId}
                  size="sm"
                  checked={Boolean(values[field.key])}
                  onCheckedChange={next => onChange(field.key, next)}
                  aria-describedby={describedBy}
                  aria-invalid={hasError || undefined}
                />
              </div>
              {error}
              <p id={descId} className="text-xs text-muted-foreground">
                {field.description}
              </p>
            </div>
          );
        }

        const stringVal =
          typeof values[field.key] === 'string'
            ? (values[field.key] as string)
            : '';

        return (
          <div key={field.key} className="space-y-1.5">
            <FieldLabel htmlFor={controlId} field={field} />
            <VariableTokenInput
              id={controlId}
              value={stringVal}
              onChange={next => onChange(field.key, next)}
              multiline={MULTILINE_KEYS.has(field.key)}
              inputMode={field.type === 'number' ? 'decimal' : 'text'}
              invalid={hasError}
              describedBy={describedBy}
              fieldLabel={label}
              about={about}
              upstreamOutputs={upstreamOutputs}
              stepLabels={stepLabels}
            />
            {error}
            <p id={descId} className="text-xs text-muted-foreground">
              {field.description}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function DeclaredOutputsList({
  referencePrefix,
  outputs,
}: {
  referencePrefix: string;
  outputs: ReadonlyArray<Field>;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-1.5 border-t border-dashed pt-3">
      <p className="text-xs font-medium text-muted-foreground">
        {t('builder.outputs.declaredHeading')}
      </p>
      {outputs.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t('builder.outputs.none')}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {outputs.map(output => (
            <li
              key={output.key}
              title={output.description}
              className="inline-flex min-h-6 max-w-full flex-wrap items-center gap-x-1.5 rounded-xl border border-border bg-muted px-2 font-mono [overflow-wrap:anywhere] text-xs text-foreground"
            >
              <span>{`{{ ${referencePrefix}.${output.key} }}`}</span>
              <span className="text-muted-foreground">{output.type}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
