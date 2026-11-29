import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router';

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
} from '@/features/builder/lib/catalogue';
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
import type {
  About,
  LinkedService,
  Workflow,
} from '@/shared/api/generated/model';
import { useListServices } from '@/shared/api/generated/services/services';
import { useGetAbout } from '@/shared/api/generated/system/system';
import {
  getGetWorkflowQueryKey,
  getListWorkflowsQueryKey,
  useCreateWorkflow,
  useGetWorkflow,
  useReplaceWorkflow,
} from '@/shared/api/generated/workflows/workflows';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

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

  const createMutation = useCreateWorkflow();
  const replaceMutation = useReplaceWorkflow();
  const isSubmitting = createMutation.isPending || replaceMutation.isPending;

  const updateDraft = (updater: (prev: WorkflowDraft) => WorkflowDraft) => {
    setSaved(false);
    setDraft(updater);
  };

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
      setServerErrors(extractWorkflowProblems(error, activeNodeIds(draft)));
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

  const renderChain = (
    chain: DraftChain,
    path: ChainPath,
    branchLabel?: string,
  ) => {
    const { reactions, condition } = chain;
    const before = reactionsBefore(draft.chain, path);
    const isTop = path.length === 0;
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
      <div className="space-y-4">
        {reactions.length === 0 && !condition && (
          <p className="text-muted-foreground rounded-md border border-dashed p-4 text-sm">
            {t('builder.condition.emptyBranch')}
          </p>
        )}

        {reactions.map((reaction, index) => {
          const stepTitle = branchLabel
            ? t('builder.reactions.branchStepHeading', {
                branch: branchLabel,
                index: index + 1,
              })
            : t('builder.reactions.stepHeading', { index: index + 1 });

          return (
            <ReactionStepCard
              key={reaction.id}
              about={about}
              reaction={reaction}
              stepTitle={stepTitle}
              upstreamOutputs={buildUpstreamOutputs(about, draft.trigger.type, [
                ...before,
                ...reactions.slice(0, index),
              ])}
              problems={serverErrors.byNode[reaction.id]}
              fieldErrors={serverErrors.byField[reaction.id]}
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
          );
        })}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size={isTop ? 'default' : 'sm'}
            onClick={() => handleAddReaction(path)}
          >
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
              size={isTop ? 'default' : 'sm'}
              onClick={() => handleAddCondition(path)}
            >
              {branchLabel
                ? t('builder.condition.addInBranch', { branch: branchLabel })
                : t('builder.condition.add')}
            </Button>
          )}
        </div>

        {condition && (
          <div className="space-y-6">
            <ConditionStepCard
              condition={condition}
              heading={
                branchLabel
                  ? t('builder.condition.nestedHeading', {
                      branch: branchLabel,
                    })
                  : t('builder.condition.heading')
              }
              upstreamOutputs={buildUpstreamOutputs(about, draft.trigger.type, [
                ...before,
                ...reactions,
              ])}
              problems={serverErrors.byNode[condition.id]}
              fieldErrors={serverErrors.byField[condition.id]}
              onChange={next => handleConditionChange(path, next)}
              onRemove={() => handleRemoveCondition(path)}
            />

            <div className="grid gap-6 lg:grid-cols-2">
              {(['true', 'false'] as const).map(branch => {
                const branchPath = [...path, branch];
                const fullLabel = pathLabel(branchPath);
                return (
                  <div
                    key={branch}
                    data-testid={`branch-${branchPath.join('-')}`}
                    className="space-y-4 rounded-lg border p-4"
                  >
                    <div>
                      <h2 className="text-lg font-semibold">{fullLabel}</h2>
                      <p className="text-muted-foreground text-sm">
                        {t(
                          branch === 'true'
                            ? 'builder.condition.trueBranchDescription'
                            : 'builder.condition.falseBranchDescription',
                        )}
                      </p>
                    </div>
                    {renderChain(
                      branch === 'true'
                        ? condition.whenTrue
                        : condition.whenFalse,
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

  const showTopErrorBanner =
    serverErrors.global.length > 0 ||
    (serverErrors.bannerKey !== null &&
      serverErrors.bannerKey !== 'builder.errors.workflowProblems');

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {workflowId ? t('builder.editTitle') : t('builder.title')}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {t('builder.subtitle')}
        </p>
      </div>

      <UnlinkedServicesWarning services={unlinkedServices} />

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <div className="space-y-4 rounded-lg border p-5 shadow-xs">
          <div className="space-y-1.5">
            <Label htmlFor="workflow-name">{t('builder.nameLabel')}</Label>
            <Input
              id="workflow-name"
              type="text"
              placeholder={t('builder.namePlaceholder')}
              value={draft.name}
              onChange={e => {
                if (nameError) setNameError(false);
                updateDraft(prev => ({ ...prev, name: e.target.value }));
              }}
              aria-invalid={nameError}
              aria-describedby={nameError ? 'workflow-name-error' : undefined}
            />
            {nameError && (
              <p
                id="workflow-name-error"
                role="alert"
                className="text-destructive text-sm"
              >
                {t('builder.errors.nameRequired')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              id="workflow-enabled"
              type="checkbox"
              checked={draft.enabled}
              onChange={e =>
                updateDraft(prev => ({ ...prev, enabled: e.target.checked }))
              }
              className="size-4 rounded border"
            />
            <Label htmlFor="workflow-enabled">
              {t('builder.enabledLabel')}
            </Label>
          </div>
        </div>

        <TriggerStepCard
          about={about}
          trigger={draft.trigger}
          problems={serverErrors.byNode[draft.trigger.id]}
          fieldErrors={serverErrors.byField[draft.trigger.id]}
          onServiceChange={handleTriggerServiceChange}
          onActionChange={handleTriggerActionChange}
          onConfigChange={handleTriggerConfigChange}
        />

        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">
              {t('builder.reactions.heading')}
            </h2>
            <p className="text-muted-foreground text-sm">
              {t('builder.reactions.description')}
            </p>
          </div>

          {renderChain(draft.chain, [])}
        </div>

        {showTopErrorBanner && (
          <div
            role="alert"
            className="border-destructive/50 bg-destructive/10 text-destructive rounded-md border p-3 text-sm"
          >
            {serverErrors.bannerKey && (
              <p className="font-medium">{t(serverErrors.bannerKey)}</p>
            )}
            {serverErrors.global.length > 0 && (
              <ul className="mt-1 list-inside list-disc space-y-0.5">
                {serverErrors.global.map((msg, idx) => (
                  <li key={`global-error-${idx}`}>{msg}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {saved && (
          <p
            role="status"
            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm font-medium text-emerald-700 dark:text-emerald-300"
          >
            {t('builder.actions.saved')}
          </p>
        )}

        <div className="flex items-center justify-end gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? t('builder.actions.saving')
              : t('builder.actions.save')}
          </Button>
        </div>
      </form>
    </section>
  );
}
