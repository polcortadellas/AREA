import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, CircleX, Plus, Split, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { ConditionStepCard } from '@/features/builder/components/ConditionStepCard';
import { ReactionStepCard } from '@/features/builder/components/ReactionStepCard';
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
import { useGetAbout } from '@/shared/api/generated/system/system';
import {
  getGetWorkflowQueryKey,
  getListWorkflowsQueryKey,
  useCreateWorkflow,
  useGetWorkflow,
  useReplaceWorkflow,
} from '@/shared/api/generated/workflows/workflows';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ToggleSwitch } from '@/shared/ui/toggle-switch';

type BuilderLocationState = { saved?: boolean } | null;

export function WorkflowBuilderPage() {
  const { t } = useTranslation();
  const { workflowId } = useParams<{ workflowId?: string }>();
  const location = useLocation();
  const initialSaved = Boolean((location.state as BuilderLocationState)?.saved);
  const aboutQuery = useGetAbout();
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

  const createMutation = useCreateWorkflow();
  const replaceMutation = useReplaceWorkflow();
  const isSubmitting = createMutation.isPending || replaceMutation.isPending;

  const updateDraft = (updater: (prev: WorkflowDraft) => WorkflowDraft) => {
    setSaved(false);
    setDirty(true);
    setDraft(updater);
  };

  // Open the steps a change added.
  const knownIds = useRef(activeNodeIds(draft));
  useEffect(() => {
    const ids = activeNodeIds(draft);
    const added = [...ids].filter(id => !knownIds.current.has(id));
    knownIds.current = ids;
    if (added.length > 0) {
      setExpanded(prev => new Set([...prev, ...added]));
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

  const handleRemoveCondition = (path: ChainPath) => {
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

  const handleRemoveReaction = (path: ChainPath, index: number) => {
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
      <div className="space-y-3">
        {reactions.length === 0 && !condition && (
          <p className="rounded-md border border-dashed bg-card p-4 text-sm text-muted-foreground">
            {t('builder.condition.emptyBranch')}
          </p>
        )}

        {reactions.length > 0 && (
          <ol className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-[23px] before:w-0.5 before:bg-border">
            {reactions.map((reaction, index) => (
              <li key={reaction.id} className="relative">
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
                  onMoveTo={value =>
                    handleMoveReactionTo(
                      path,
                      index,
                      value === 'top' ? [] : (value.split('-') as Branch[]),
                    )
                  }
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
                  onRemove={() => handleRemoveReaction(path, index)}
                />
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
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
              variant="outline"
              size="sm"
              onClick={() => handleAddCondition(path)}
            >
              <Split aria-hidden="true" />
              {branchLabel
                ? t('builder.condition.addInBranch', { branch: branchLabel })
                : t('builder.condition.add')}
            </Button>
          )}
        </div>

        {condition && (
          <div className="space-y-4">
            <ConditionStepCard
              about={about}
              condition={condition}
              heading={conditionTitle(branchLabel)}
              upstreamOutputs={buildUpstreamOutputs(about, draft.trigger.type, [
                ...before,
                ...reactions,
              ])}
              stepLabels={stepLabels}
              problems={serverErrors.byNode[condition.id]}
              fieldErrors={serverErrors.byField[condition.id]}
              expanded={isExpanded(condition.id)}
              onToggle={() => toggleStep(condition.id)}
              onChange={next => handleConditionChange(path, next)}
              onRemove={() => handleRemoveCondition(path)}
            />

            <div className="grid gap-4 pl-4 lg:grid-cols-2">
              {(['true', 'false'] as const).map(branch => {
                const branchPath = [...path, branch];
                const fullLabel = pathLabel(branchPath);
                const isTrue = branch === 'true';
                return (
                  <div
                    key={branch}
                    data-testid={`branch-${branchPath.join('-')}`}
                    className={cn(
                      'min-w-0 space-y-3 border-l-[3px] pl-4',
                      isTrue
                        ? 'border-solid border-success'
                        : 'border-dashed border-branch-false',
                    )}
                  >
                    <div className="space-y-1">
                      <h2
                        className={cn(
                          'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold',
                          isTrue
                            ? 'bg-success-soft text-success'
                            : 'bg-branch-false-soft text-branch-false',
                        )}
                      >
                        {isTrue ? (
                          <Check aria-hidden="true" className="size-3.5" />
                        ) : (
                          <X aria-hidden="true" className="size-3.5" />
                        )}
                        {fullLabel}
                      </h2>
                      <p className="text-sm text-muted-foreground">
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
                  </div>
                );
              })}
            </div>
          </div>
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
      <div className="sticky top-[61px] z-20 -mx-4 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <h1 className="sr-only">{pageTitle}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Link
            to={workflowId ? `/workflows/${workflowId}/runs` : '/'}
            aria-label={t('builder.header.back')}
            title={t('builder.header.back')}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </Link>
          <div className="min-w-[12rem] flex-1">
            <label htmlFor="workflow-name" className="sr-only">
              {t('builder.nameLabel')}
            </label>
            <input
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
                'h-10 w-full rounded-md border border-transparent bg-transparent px-2 text-xl font-semibold hover:border-input focus:border-input',
                nameError && 'border-destructive',
              )}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 text-sm">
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
            <p
              role="status"
              className="inline-flex min-w-[5rem] items-center gap-1.5 text-[13px] text-muted-foreground"
            >
              {saved ? (
                <>
                  <Check aria-hidden="true" className="size-4 text-success" />
                  {t('builder.actions.saved')}
                </>
              ) : dirty ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full bg-warning"
                  />
                  {t('builder.header.unsaved')}
                </>
              ) : null}
            </p>
            <Button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting || undefined}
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
            className="mt-1 pl-12 text-sm text-destructive"
          >
            {t('builder.errors.nameRequired')}
          </p>
        )}
      </div>

      <UnlinkedServicesWarning services={unlinkedServices} />

      {showErrorAlert && (
        <div
          role="alert"
          className="flex gap-3 rounded-[10px] border border-destructive/40 bg-destructive-soft p-4 text-sm"
        >
          <CircleX
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-destructive"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-semibold text-destructive">
              {problemCount > 0
                ? t('builder.errors.summary', { count: problemCount })
                : serverErrors.bannerKey && t(serverErrors.bannerKey)}
            </p>
            {problemCount > 0 && (
              <ul className="space-y-1.5">
                {stepProblems.map(({ nodeId, message }, index) => (
                  <li
                    key={`${nodeId}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                  >
                    <span className="min-w-0 text-foreground">
                      <span className="font-medium">
                        {stepLabels[nodeId] ?? nodeId}
                      </span>
                      : {message}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => showStep(nodeId)}
                    >
                      {t('builder.errors.showStep')}
                    </Button>
                  </li>
                ))}
                {serverErrors.global.map((message, index) => (
                  <li key={`global-${index}`} className="text-foreground">
                    {message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <h2 className="sr-only">{t('builder.stepsHeading')}</h2>
      <ol className="relative space-y-4">
        <li>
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
        </li>
        <li className="space-y-3">
          <h2 className="sr-only">{t('builder.reactions.heading')}</h2>
          {renderChain(draft.chain, [])}
        </li>
      </ol>
    </form>
  );
}
