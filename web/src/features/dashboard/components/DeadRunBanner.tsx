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
import { useLanguage } from '@/shared/i18n/useLanguage';

/** The first failed step, in execution order, with its position and title. */
function findFailedStep(
  run: RunDetail,
  workflow: Workflow | null | undefined,
  about: About | undefined,
  language: string,
) {
  const ordered = orderRunSteps(run.steps, workflow);
  const index = ordered.findIndex(step => step.status === 'FAILED');
  if (index < 0) return undefined;
  const step = ordered[index];
  const node = workflow?.nodes.find(n => n.id === step.node_id);
  return {
    step,
    index,
    title: node ? nodeTitle(about, node, language).title : step.node_id,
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
  const language = useLanguage();
  const about = useGetAbout().data;
  const failed = findFailedStep(run, workflow, about, language);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[16px] border-2 border-destructive bg-card px-5 py-[18px] shadow-hero shadow-destructive">
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 -rotate-4 items-center justify-center rounded-[12px] border-2 border-m-ink bg-destructive text-status-foreground"
      >
        <OctagonX className="size-[22px]" />
      </span>
      <div className="min-w-[14rem] flex-[1_1_320px] space-y-0.5 text-sm">
        <p className="font-display text-lg leading-6 font-extrabold">
          {failed
            ? t('dashboard.history.deadTitleAttempt', {
                count: failed.step.attempt,
              })
            : t('dashboard.history.deadTitle')}
        </p>
        <p className="text-muted-foreground">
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
