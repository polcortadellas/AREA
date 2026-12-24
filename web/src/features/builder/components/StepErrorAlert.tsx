import { CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useServerMessage } from '@/shared/i18n/useServerMessage';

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
  const serverMessage = useServerMessage();

  if (!problems || problems.length === 0) {
    return null;
  }

  return (
    <div
      id={`step-error-${nodeId}`}
      data-testid={`step-error-${nodeId}`}
      role="alert"
      className="flex gap-2.5 rounded-md border-2 border-destructive bg-card px-3 py-2.5 text-sm text-foreground shadow-card shadow-destructive"
    >
      <CircleX
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-destructive"
      />
      <div>
        <p className="font-medium">
          {t('builder.errors.stepProblems', { step: stepLabel })}
        </p>
        <ul className="mt-1 list-inside list-disc space-y-0.5">
          {problems.map((problem, index) => (
            <li key={`${nodeId}-problem-${index}`}>{serverMessage(problem)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
