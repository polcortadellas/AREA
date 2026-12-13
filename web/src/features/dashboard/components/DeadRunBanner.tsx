import { OctagonX, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  nodeTitle,
  orderRunSteps,
  type About,
  type RunDetail,
  type Workflow,
} from '@area/shared';
import { useGetAbout } from '@/shared/api/generated/system/system';
import { Button } from '@/shared/ui/button';

/** The first failed step, in execution order, with its position and title. */
function findFailedStep(
  run: RunDetail,
  workflow: Workflow | null | undefined,
  about: About | undefined,
) {
  const ordered = orderRunSteps(run.steps, workflow);
  const index = ordered.findIndex(step => step.status === 'FAILED');
  if (index < 0) return undefined;
  const step = ordered[index];
  const node = workflow?.nodes.find(n => n.id === step.node_id);
  return {
    step,
    index,
    title: node ? nodeTitle(about, node).title : step.node_id,
  };
}

/** Explains a dead-lettered run and offers to replay it from the failed step. */
export function DeadRunBanner({
  run,
  workflow,
  actionLabel,
  replaying,
  disabled,
  onReplay,
}: {
  run: RunDetail;
  workflow?: Workflow | null;
  actionLabel: string;
  replaying: boolean;
  disabled?: boolean;
  onReplay: () => void;
}) {
  const { t } = useTranslation();
  const about = useGetAbout().data;
  const failed = findFailedStep(run, workflow, about);

  return (
    <div className="flex flex-wrap items-start gap-3 rounded-[10px] border border-destructive/40 bg-destructive-soft p-4">
      <OctagonX
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-destructive"
      />
      <div className="min-w-[14rem] flex-1 space-y-1 text-sm">
        <p className="font-semibold text-destructive">
          {failed
            ? t('dashboard.history.deadTitleAttempt', {
                count: failed.step.attempt,
              })
            : t('dashboard.history.deadTitle')}
        </p>
        <p className="text-foreground">
          {failed
            ? t('dashboard.history.deadResume', {
                step: `${t('dashboard.history.stepNumber', { index: failed.index + 1 })} · ${failed.title}`,
              })
            : t('dashboard.dead.replayHint')}
        </p>
      </div>
      <Button
        type="button"
        disabled={replaying || disabled}
        aria-busy={replaying || undefined}
        onClick={onReplay}
      >
        <RotateCcw
          aria-hidden="true"
          className={replaying ? 'animate-spin' : undefined}
        />
        {replaying ? t('dashboard.dead.replaying') : actionLabel}
      </Button>
    </div>
  );
}
