import { CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function StepErrorAlert({
  nodeId,
  stepLabel,
  problems,
}: {
  nodeId: string;
  stepLabel: string;
  problems?: ReadonlyArray<string>;
}) {
  const { t } = useTranslation();

  if (!problems || problems.length === 0) {
    return null;
  }

  return (
    <div
      id={`step-error-${nodeId}`}
      data-testid={`step-error-${nodeId}`}
      role="alert"
      className="flex gap-2.5 rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive"
    >
      <CircleX aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">
          {t('builder.errors.stepProblems', { step: stepLabel })}
        </p>
        <ul className="mt-1 list-inside list-disc space-y-0.5">
          {problems.map((problem, index) => (
            <li key={`${nodeId}-problem-${index}`}>{problem}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
