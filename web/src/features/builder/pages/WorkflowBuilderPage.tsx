import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, CircleX, Plus, Split, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Link,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from 'react-router';

import { ConditionStepCard } from '@/features/builder/components/ConditionStepCard';
import { ReactionStepCard } from '@/features/builder/components/ReactionStepCard';
import { SpineRow } from '@/features/builder/components/StepCard';
import { TriggerStepCard } from '@/features/builder/components/TriggerStepCard';
import {
  buildUpstreamOutputs,
  defaultInputValues,
  findNodeByType,
  findServiceByName,
  reactionServices,
  triggerServices,
} from '@area/shared';
import {
  emptyWorkflowErrors,
  extractWorkflowProblems,
  type ParsedWorkflowErrors,
} from '@/features/builder/lib/errors';
import {
  activeNodeIds,
  chainPaths,
  chainReactions,
  createDefaultReaction,
  createInitialDraft,
  fromWorkflow,
  moveReaction,
  nextNodeId,
  reactionsBefore,
  toWorkflowInput,
  updateChainAt,
  type Branch,
  type ChainPath,
  type DraftChain,
  type DraftCondition,
  type DraftReaction,
  type WorkflowDraft,
} from '@/features/builder/lib/workflowGraph';
import {
  findUnlinkedWorkflowServices,
  UnlinkedServicesWarning,
} from '@/features/services';
import type { About, LinkedService, Workflow } from '@area/shared';
import { useListServices } from '@/shared/api/generated/services/services';
import { useAbout } from '@/shared/api/useAbout';
import {
  getGetWorkflowQueryKey,
  getListWorkflowsQueryKey,
  useCreateWorkflow,
  useGetWorkflow,
  useReplaceWorkflow,
} from '@/shared/api/generated/workflows/workflows';
import { usePageTitle } from '@/shared/a11y/usePageTitle';
import { stepFillClass } from '@/shared/lib/serviceColor';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ToggleSwitch } from '@/shared/ui/toggle-switch';
import { useServerMessage } from '@/shared/i18n/useServerMessage';

type BuilderLocationState = { saved?: boolean } | null;

export function WorkflowBuilderPage() {
  const { t } = useTranslation();
  const { workflowId } = useParams<{ workflowId?: string }>();
  usePageTitle(workflowId ? t('builder.editTitle') : t('builder.title'));
  const location = useLocation();
  const initialSaved = Boolean((location.state as BuilderLocationState)?.saved);
  const aboutQuery = useAbout();
  const linkedServicesQuery = useListServices();
  const workflowQuery = useGetWorkflow(workflowId ?? '', {
    query: { enabled: Boolean(workflowId) },
  });

  if (aboutQuery.isPending || (workflowId && workflowQuery.isPending)) {
    return (
      <section aria-busy="true" className="py-8">
        <h1 className="text-2xl font-semibold">
          {workflowId ? t('builder.editTitle') : t('builder.title')}
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">
          {t('builder.loading')}
        </p>
      </section>
    );
  }

  if (
    aboutQuery.isError ||
    !aboutQuery.data ||
    (workflowId && workflowQuery.isError)
  ) {
    return (
      <section className="py-8">
        <h1 className="text-2xl font-semibold">
          {workflowId ? t('builder.editTitle') : t('builder.title')}
        </h1>
        <p role="alert" className="text-destructive mt-2 text-sm">
          {t('builder.loadError')}
        </p>
      </section>
    );
  }

  const about = aboutQuery.data;
  if (
    triggerServices(about).length === 0 ||
    reactionServices(about).length === 0
  ) {
    return (
      <section className="py-8">
        <h1 className="text-2xl font-semibold">
          {workflowId ? t('builder.editTitle') : t('builder.title')}
        </h1>
        <p role="alert" className="text-muted-foreground mt-2 text-sm">
          {t('builder.emptyCatalogue')}
        </p>
      </section>
    );
  }

  return (
    <WorkflowBuilderForm
      key={workflowId ? `edit-${workflowId}` : 'create'}
      about={about}
      linkedServices={linkedServicesQuery.data}
      workflowId={workflowId}
      existingWorkflow={workflowQuery.data}
      initialSaved={initialSaved}
    />
  );
}

function WorkflowBuilderForm({
  about,
  linkedServices,
  workflowId,
  existingWorkflow,
  initialSaved = false,
}: {
  about: About;
  linkedServices?: ReadonlyArray<LinkedService>;
  workflowId?: string;
  existingWorkflow?: Workflow;
  initialSaved?: boolean;
}) {
  const { t } = useTranslation();
  const serverMessage = useServerMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<WorkflowDraft>(() =>
    existingWorkflow
      ? fromWorkflow(existingWorkflow, about)
      : createInitialDraft(about),
  );
  const [nameError, setNameError] = useState(false);
  const [serverErrors, setServerErrors] =
    useState<ParsedWorkflowErrors>(emptyWorkflowErrors);
  const [saved, setSaved] = useState(initialSaved);
  const [dirty, setDirty] = useState(false);
  // One step open by default: the trigger. New steps and steps with errors open too.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () =>
      new Set([
        draft.trigger.id,
        ...(existingWorkflow ? [] : chainReactions(draft.chain).map(r => r.id)),
      ]),
  );
  const isExpanded = (id: string) => expanded.has(id);
  const toggleStep = (id: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const expandSteps = (ids: Iterable<string>) =>
    setExpanded(prev => new Set([...prev, ...ids]));
  const showStep = (id: string) => {
    expandSteps([id]);
    requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>(
        `[data-node-id="${id}"]`,
      );
      element?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      element?.querySelector<HTMLElement>('button[aria-expanded]')?.focus();
    });
  };

  // The step to focus once the change to the draft is on the page. In an effect
  // and not on a timer, which could take the focus from the user's next action.
  const nextFocus = useRef<string | undefined>(undefined);
  /** The step above `id` on the page: it takes the focus when `id` goes away. */
  const stepBefore = (id: string) => {
    const ids = Array.from(
      document.querySelectorAll<HTMLElement>('[data-node-id]'),
      element => element.dataset.nodeId,
    );
    return ids[Math.max(ids.indexOf(id) - 1, 0)];
  };
  const nameRef = useRef<HTMLInputElement>(null);

  // The first save opens the edit page, without the button that was pressed.
  const saveRef = useRef<HTMLButtonElement>(null);
  const justCreated = useNavigationType() === 'REPLACE' && initialSaved;
  useEffect(() => {
    if (justCreated) saveRef.current?.focus();
  }, [justCreated]);

  const createMutation = useCreateWorkflow();
  const replaceMutation = useReplaceWorkflow();
  const isSubmitting = createMutation.isPending || replaceMutation.isPending;

  const updateDraft = (updater: (prev: WorkflowDraft) => WorkflowDraft) => {
    setSaved(false);
    setDirty(true);
    setDraft(updater);
  };

  // Open the steps a change added, and go to the highest one.
  const knownIds = useRef(activeNodeIds(draft));
  useEffect(() => {
    const ids = activeNodeIds(draft);
    const added = [...ids].filter(id => !knownIds.current.has(id));
    knownIds.current = ids;
    if (added.length > 0) {
      setExpanded(prev => new Set([...prev, ...added]));
      const steps = document.querySelectorAll<HTMLElement>('[data-node-id]');
      nextFocus.current = Array.from(
        steps,
        step => step.dataset.nodeId ?? '',
      ).find(id => added.includes(id));
    }
    if (nextFocus.current) {
      document
        .querySelector(`[data-node-id="${nextFocus.current}"]`)
        ?.querySelector<HTMLElement>('button[aria-expanded]')
        ?.focus();
      nextFocus.current = undefined;
    }
  }, [draft]);

  const handleTriggerServiceChange = (serviceName: string) => {
    const service = findServiceByName(about, serviceName);
    const firstAction = service?.actions[0];
    updateDraft(prev => ({
      ...prev,
      trigger: {
        ...prev.trigger,
        service: serviceName,
        type: firstAction?.type ?? '',
        config: defaultInputValues(firstAction?.inputs ?? []),
      },
    }));
  };

  const handleTriggerActionChange = (actionType: string) => {
    const action = findNodeByType(about, 'trigger', actionType);
    updateDraft(prev => ({
      ...prev,
      trigger: {
        ...prev.trigger,
        type: actionType,
        config: defaultInputValues(action?.inputs ?? []),
      },
    }));
  };

  const handleTriggerConfigChange = (key: string, value: string | boolean) => {
    updateDraft(prev => ({
      ...prev,
      trigger: {
        ...prev.trigger,
        config: { ...prev.trigger.config, [key]: value },
      },
    }));
  };

  const updateChain = (
    path: ChainPath,
    update: (chain: DraftChain) => DraftChain,
  ) => {
    updateDraft(prev => ({
      ...prev,
      chain: updateChainAt(prev.chain, path, update),
    }));
  };

  const updateReactions = (
    path: ChainPath,
    update: (list: DraftReaction[]) => DraftReaction[],
  ) => {
    updateChain(path, chain => ({
      ...chain,
      reactions: update([...chain.reactions]),
    }));
  };

  const updateReactionAt = (
    path: ChainPath,
    index: number,
    update: (reaction: DraftReaction) => DraftReaction,
  ) => {
    updateReactions(path, list =>
      list.map((item, i) => (i === index ? update(item) : item)),
    );
  };

  // Reactions are named after the branch they start in, e.g. true_2.
  const reactionPrefix = (path: ChainPath) => path.at(-1) ?? 'reaction';

  const handleAddCondition = (path: ChainPath) => {
    updateDraft(prev => {
      const used = activeNodeIds(prev);
      const id = nextNodeId('condition', used, true);
      used.add(id);
      const trueId = nextNodeId('true', used);
      used.add(trueId);
      const falseId = nextNodeId('false', used);
      return {
        ...prev,
        chain: updateChainAt(prev.chain, path, chain => ({
          ...chain,
          condition: {
            id,
            left: '',
            op: 'equal',
            right: '',
            whenTrue: {
              reactions: [createDefaultReaction(about, trueId)],
              condition: null,
            },
            whenFalse: {
              reactions: [createDefaultReaction(about, falseId)],
              condition: null,
            },
          },
        })),
      };
    });
  };

  const handleRemoveCondition = (path: ChainPath, id: string) => {
    nextFocus.current = stepBefore(id);
    updateDraft(prev => ({
      ...prev,
      chain: updateChainAt(prev.chain, path, chain =>
        // The top chain must keep one step for the trigger to lead to.
        path.length === 0 && chain.reactions.length === 0
          ? {
              reactions: [
                createDefaultReaction(
                  about,
                  nextNodeId('reaction', activeNodeIds(prev)),
                ),
              ],
              condition: null,
            }
          : { ...chain, condition: null },
      ),
    }));
  };

  const handleConditionChange = (path: ChainPath, next: DraftCondition) => {
    updateChain(path, chain =>
      chain.condition
        ? { ...chain, condition: { ...chain.condition, ...next } }
        : chain,
    );
  };

  const handleAddReaction = (path: ChainPath) => {
    updateDraft(prev => {
      const id = nextNodeId(reactionPrefix(path), activeNodeIds(prev));
      return {
        ...prev,
        chain: updateChainAt(prev.chain, path, chain => ({
          ...chain,
          reactions: [...chain.reactions, createDefaultReaction(about, id)],
        })),
      };
    });
  };

  const handleRemoveReaction = (path: ChainPath, index: number, id: string) => {
    nextFocus.current = stepBefore(id);
    updateReactions(path, list => list.filter((_, i) => i !== index));
  };

  const handleMoveReaction = (
    path: ChainPath,
    index: number,
    direction: -1 | 1,
  ) => {
    updateReactions(path, list => {
      const target = index + direction;
      if (target < 0 || target >= list.length) return list;
      const copy = [...list];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleMoveReactionTo = (
    path: ChainPath,
    index: number,
    to: ChainPath,
  ) => {
    updateDraft(prev => ({
      ...prev,
      chain: moveReaction(prev.chain, path, index, to),
    }));
  };

  const handleReactionServiceChange = (
    path: ChainPath,
    index: number,
    serviceName: string,
  ) => {
    const service = findServiceByName(about, serviceName);
    const firstReaction = service?.reactions[0];
    updateReactionAt(path, index, item => ({
      ...item,
      service: serviceName,
      type: firstReaction?.type ?? '',
      config: defaultInputValues(firstReaction?.inputs ?? []),
    }));
  };

  const handleReactionTypeChange = (
    path: ChainPath,
    index: number,
    reactionType: string,
  ) => {
    const reactionDef = findNodeByType(about, 'reaction', reactionType);
    updateReactionAt(path, index, item => ({
      ...item,
      type: reactionType,
      config: defaultInputValues(reactionDef?.inputs ?? []),
    }));
  };

  const handleReactionConfigChange = (
    path: ChainPath,
    index: number,
    key: string,
    value: string | boolean,
  ) => {
    updateReactionAt(path, index, item => ({
      ...item,
      config: { ...item.config, [key]: value },
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(false);

    if (!draft.name.trim()) {
      setNameError(true);
      nameRef.current?.focus();
      return;
    }
    setNameError(false);
    setServerErrors(emptyWorkflowErrors());

    const payload = toWorkflowInput(draft, about);
    try {
      if (workflowId) {
        const updated = await replaceMutation.mutateAsync({
          workflowId,
          data: payload,
        });
        queryClient.setQueryData(getGetWorkflowQueryKey(workflowId), updated);
        await queryClient.invalidateQueries({
          queryKey: getListWorkflowsQueryKey(),
        });
        setSaved(true);
        setDirty(false);
      } else {
        const created = await createMutation.mutateAsync({ data: payload });
        queryClient.setQueryData(getGetWorkflowQueryKey(created.id), created);
        await queryClient.invalidateQueries({
          queryKey: getListWorkflowsQueryKey(),
        });
        await navigate(`/workflows/${created.id}/edit`, {
          replace: true,
          state: { saved: true },
        });
      }
    } catch (error) {
      const parsed = extractWorkflowProblems(error, activeNodeIds(draft));
      setServerErrors(parsed);
      expandSteps(Object.keys(parsed.byNode));
    }
  };

  const pathLabel = (path: ChainPath) =>
    path
      .map(branch =>
        t(
          branch === 'true'
            ? 'builder.condition.trueBranch'
            : 'builder.condition.falseBranch',
        ),
      )
      .join(' › ');

  // A chain is identified in a <select> by its branches joined with '-', the top chain by 'top'.
  const pathKey = (path: ChainPath) => path.join('-') || 'top';
  const allPaths = chainPaths(draft.chain);

  const reactionTitle = (branchLabel: string | undefined, index: number) =>
    branchLabel
      ? t('builder.reactions.branchStepHeading', {
          branch: branchLabel,
          index: index + 1,
        })
      : t('builder.reactions.stepHeading', { index: index + 1 });
  const conditionTitle = (branchLabel: string | undefined) =>
    branchLabel
      ? t('builder.condition.nestedHeading', { branch: branchLabel })
      : t('builder.condition.heading');

  // Visible label of every step, by node id: the picker and the error list use them.
  const stepLabels: Record<string, string> = {
    trigger: t('builder.trigger.heading'),
    [draft.trigger.id]: t('builder.trigger.heading'),
  };
  const collectLabels = (chain: DraftChain, path: ChainPath) => {
    const branchLabel = path.length > 0 ? pathLabel(path) : undefined;
    chain.reactions.forEach((reaction, index) => {
      stepLabels[reaction.id] = reactionTitle(branchLabel, index);
    });
    if (chain.condition) {
      stepLabels[chain.condition.id] = conditionTitle(branchLabel);
      collectLabels(chain.condition.whenTrue, [...path, 'true']);
      collectLabels(chain.condition.whenFalse, [...path, 'false']);
    }
  };
  collectLabels(draft.chain, []);

  const renderChain = (
    chain: DraftChain,
    path: ChainPath,
    branchLabel?: string,
  ) => {
    const { reactions, condition } = chain;
    const before = reactionsBefore(draft.chain, path);
    const isTop = path.length === 0;
    const tone = isTop ? 'neutral' : path[path.length - 1];
    // A branch may end up empty (the server then says so); the top chain may not.
    const canTakeOut = !isTop || reactions.length > 1 || condition !== null;
    const moveTargets = canTakeOut
      ? allPaths
          .filter(p => pathKey(p) !== pathKey(path))
          .map(p => ({
            value: pathKey(p),
            label: p.length > 0 ? pathLabel(p) : t('builder.reactions.heading'),
          }))
      : [];

    return (
      <div>
        {reactions.length === 0 && !condition && (
          <p className="mb-3 rounded-md border border-dashed border-input bg-card p-4 text-sm text-muted-foreground">
            {t('builder.condition.emptyBranch')}
          </p>
        )}

        {reactions.length > 0 && (
          <ol>
            {reactions.map((reaction, index) => (
              <li key={reaction.id}>
                <SpineRow
                  size="sm"
                  fill={stepFillClass('neutral', reaction.service)}
                >
                  <ReactionStepCard
                    about={about}
                    reaction={reaction}
                    stepTitle={reactionTitle(branchLabel, index)}
                    tone={tone}
                    upstreamOutputs={buildUpstreamOutputs(
                      about,
                      draft.trigger.type,
                      [...before, ...reactions.slice(0, index)],
                    )}
                    stepLabels={stepLabels}
                    problems={serverErrors.byNode[reaction.id]}
                    fieldErrors={serverErrors.byField[reaction.id]}
                    expanded={isExpanded(reaction.id)}
                    onToggle={() => toggleStep(reaction.id)}
                    canMoveUp={index > 0}
                    canMoveDown={index < reactions.length - 1}
                    canRemove={canTakeOut}
                    moveTargets={moveTargets}
                    onMoveTo={value => {
                      nextFocus.current = reaction.id;
                      handleMoveReactionTo(
                        path,
                        index,
                        value === 'top' ? [] : (value.split('-') as Branch[]),
                      );
                    }}
                    onServiceChange={serviceName =>
                      handleReactionServiceChange(path, index, serviceName)
                    }
                    onReactionChange={reactionType =>
                      handleReactionTypeChange(path, index, reactionType)
                    }
                    onConfigChange={(key, value) =>
                      handleReactionConfigChange(path, index, key, value)
                    }
                    onMoveUp={() => handleMoveReaction(path, index, -1)}
                    onMoveDown={() => handleMoveReaction(path, index, 1)}
                    onRemove={() =>
                      handleRemoveReaction(path, index, reaction.id)
                    }
                  />
                </SpineRow>
              </li>
            ))}
          </ol>
        )}

        <SpineRow size="sm" dot={false} last={!condition}>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink text-left whitespace-normal"
              onClick={() => handleAddReaction(path)}
            >
              <Plus aria-hidden="true" />
              {branchLabel
                ? t('builder.condition.addBranchReaction', {
                    branch: branchLabel,
                  })
                : t('builder.reactions.add')}
            </Button>
            {!condition && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink text-left whitespace-normal"
                onClick={() => handleAddCondition(path)}
              >
                <Split aria-hidden="true" />
                {branchLabel
                  ? t('builder.condition.addInBranch', { branch: branchLabel })
                  : t('builder.condition.add')}
              </Button>
            )}
          </div>
        </SpineRow>

        {condition && (
          <SpineRow fill="bg-m-yellow" last>
            <div className="space-y-4">
              <ConditionStepCard
                about={about}
                condition={condition}
                heading={conditionTitle(branchLabel)}
                upstreamOutputs={buildUpstreamOutputs(
                  about,
                  draft.trigger.type,
                  [...before, ...reactions],
                )}
                stepLabels={stepLabels}
                problems={serverErrors.byNode[condition.id]}
                fieldErrors={serverErrors.byField[condition.id]}
                expanded={isExpanded(condition.id)}
                onToggle={() => toggleStep(condition.id)}
                onChange={next => handleConditionChange(path, next)}
                onRemove={() => handleRemoveCondition(path, condition.id)}
              />

              {/* Side by side from 1024px, stacked below. */}
              <div className="grid gap-6 pt-2 lg:grid-cols-2">
                {(['true', 'false'] as const).map(branch => {
                  const branchPath = [...path, branch];
                  const fullLabel = pathLabel(branchPath);
                  const isTrue = branch === 'true';
                  return (
                    <section
                      key={branch}
                      aria-label={fullLabel}
                      data-testid={`branch-${branchPath.join('-')}`}
                      className={cn(
                        // Rail: solid lime for True, dashed pink for False, so
                        // line style, icon and label each tell them apart.
                        'min-w-0 space-y-3 border-l-[6px] pt-0.5 pb-1 pl-4',
                        isTrue
                          ? 'border-solid border-m-lime'
                          : 'border-dashed border-m-pink',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2
                          className={cn(
                            'inline-flex h-[30px] -rotate-2 items-center gap-1.5 rounded-full border-2 border-m-ink px-3 font-display text-sm font-extrabold text-m-ink',
                            isTrue ? 'bg-m-lime' : 'bg-m-pink',
                          )}
                        >
                          {isTrue ? (
                            <Check aria-hidden="true" className="size-3.5" />
                          ) : (
                            <X aria-hidden="true" className="size-3.5" />
                          )}
                          {fullLabel}
                        </h2>
                        <p className="text-[13px] text-muted-foreground">
                          {t(
                            isTrue
                              ? 'builder.condition.trueBranchDescription'
                              : 'builder.condition.falseBranchDescription',
                          )}
                        </p>
                      </div>
                      {renderChain(
                        isTrue ? condition.whenTrue : condition.whenFalse,
                        branchPath,
                        fullLabel,
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          </SpineRow>
        )}
      </div>
    );
  };

  const activeNodes = [
    { kind: 'trigger' as const, type: draft.trigger.type },
    ...chainReactions(draft.chain).map(reaction => ({
      kind: 'reaction' as const,
      type: reaction.type,
    })),
  ];
  const unlinkedServices = findUnlinkedWorkflowServices(
    about,
    linkedServices,
    activeNodes,
  );

  const stepProblems = Object.entries(serverErrors.byNode).flatMap(
    ([nodeId, messages]) => messages.map(message => ({ nodeId, message })),
  );
  const problemCount = stepProblems.length + serverErrors.global.length;
  const showErrorAlert = serverErrors.bannerKey !== null || problemCount > 0;
  const pageTitle = workflowId ? t('builder.editTitle') : t('builder.title');

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {/* Black, full-bleed sticky bar: the same in both themes. */}
      <div className="z-20 roomy:sticky roomy:top-[61px] -mx-[calc(50vw-50%)] -mt-8 border-b-2 border-ink-strong bg-m-ink px-[calc(50vw-50%)] py-3 text-m-paper">
        <h1 className="sr-only">{pageTitle}</h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 flex-[1_1_360px] items-center gap-2">
            <Link
              to={workflowId ? `/workflows/${workflowId}/runs` : '/'}
              aria-label={t('builder.header.back')}
              title={t('builder.header.back')}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-m-paper hover:bg-m-paper hover:text-m-ink"
            >
              <ArrowLeft aria-hidden="true" className="size-5" />
            </Link>
            <label htmlFor="workflow-name" className="sr-only">
              {t('builder.nameLabel')}
            </label>
            <input
              ref={nameRef}
              id="workflow-name"
              type="text"
              required
              maxLength={100}
              placeholder={t('builder.namePlaceholder')}
              value={draft.name}
              onChange={e => {
                if (nameError) setNameError(false);
                updateDraft(prev => ({ ...prev, name: e.target.value }));
              }}
              aria-invalid={nameError || undefined}
              aria-describedby={nameError ? 'workflow-name-error' : undefined}
              className={cn(
                'h-10 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 font-display text-xl font-extrabold tracking-[-0.01em] text-m-paper placeholder:text-m-grey hover:border-m-grey focus:border-m-grey',
                nameError && 'border-2 border-m-pink',
              )}
            />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2.5 text-sm font-medium text-m-grey">
              <label htmlFor="workflow-enabled">
                {t('builder.enabledLabel')}
              </label>
              <ToggleSwitch
                id="workflow-enabled"
                size="sm"
                checked={draft.enabled}
                onCheckedChange={checked =>
                  updateDraft(prev => ({ ...prev, enabled: checked }))
                }
              />
            </span>
            <p role="status" className="inline-flex items-center">
              {saved ? (
                <span
                  id="workflow-saved"
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap text-m-lime"
                >
                  <Check aria-hidden="true" className="size-4" />
                  {t('builder.actions.saved')}
                </span>
              ) : dirty ? (
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-m-yellow px-3 text-[13px] font-semibold whitespace-nowrap text-m-ink">
                  <span
                    aria-hidden="true"
                    className="size-[7px] rounded-full bg-m-ink"
                  />
                  {t('builder.header.unsaved')}
                </span>
              ) : null}
            </p>
            <Button
              ref={saveRef}
              type="submit"
              aria-describedby={saved ? 'workflow-saved' : undefined}
              disabled={isSubmitting}
              aria-busy={isSubmitting || undefined}
              className="border-m-lime px-[18px] font-bold shadow-m-pink"
            >
              {isSubmitting
                ? t('builder.actions.saving')
                : t('builder.actions.save')}
            </Button>
          </div>
        </div>
        {nameError && (
          <p
            id="workflow-name-error"
            role="alert"
            className="mt-1 pl-12 text-sm font-medium text-m-pink"
          >
            {t('builder.errors.nameRequired')}
          </p>
        )}
      </div>

      <UnlinkedServicesWarning services={unlinkedServices} />

      {showErrorAlert && (
        <div
          role="alert"
          className="flex gap-3.5 rounded-lg border-2 border-ink-strong bg-card px-4 py-3.5 text-sm shadow-[5px_5px_0_var(--m-pink)]"
        >
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 -rotate-4 items-center justify-center rounded-[10px] border-2 border-m-ink bg-m-pink text-m-ink"
          >
            <CircleX className="size-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-display text-[17px] leading-[22px] font-extrabold tracking-[-0.01em]">
              {problemCount > 0
                ? t('builder.errors.summary', { count: problemCount })
                : serverErrors.bannerKey && t(serverErrors.bannerKey)}
            </p>
            {problemCount > 0 && (
              <ul className="space-y-2">
                {stepProblems.map(({ nodeId, message }, index) => (
                  <li
                    key={`${nodeId}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                  >
                    <span className="min-w-0 text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {stepLabels[nodeId] ?? nodeId}
                      </span>
                      : {serverMessage(message)}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      className="border-m-ink bg-m-pink text-m-ink hover:bg-m-pink hover:brightness-105"
                      onClick={() => showStep(nodeId)}
                    >
                      {t('builder.errors.showStep')}
                    </Button>
                  </li>
                ))}
                {serverErrors.global.map(({ node, message }, index) => (
                  <li key={`global-${index}`} className="text-foreground">
                    {node && `${node}: `}
                    {serverMessage(message)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <h2 className="sr-only">{t('builder.stepsHeading')}</h2>
      <ol>
        <li>
          <SpineRow fill="bg-m-lime">
            <TriggerStepCard
              about={about}
              trigger={draft.trigger}
              problems={serverErrors.byNode[draft.trigger.id]}
              fieldErrors={serverErrors.byField[draft.trigger.id]}
              expanded={isExpanded(draft.trigger.id)}
              onToggle={() => toggleStep(draft.trigger.id)}
              onServiceChange={handleTriggerServiceChange}
              onActionChange={handleTriggerActionChange}
              onConfigChange={handleTriggerConfigChange}
            />
          </SpineRow>
        </li>
        <li>
          <h2 className="sr-only">{t('builder.reactions.heading')}</h2>
          {renderChain(draft.chain, [])}
        </li>
      </ol>
    </form>
  );
}
