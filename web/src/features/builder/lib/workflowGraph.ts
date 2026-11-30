import type {
  About,
  Edge,
  Field,
  Workflow,
  WorkflowInput,
  WorkflowNode,
  WorkflowNodeConfig,
} from '@/shared/api/generated/model';
import {
  defaultInputValues,
  findNodeByType,
  findServiceByNodeType,
  reactionServices,
  triggerServices,
} from './catalogue';

export const CONDITION_OPERATORS = [
  'equal',
  'not_equal',
  'greater_than',
  'less_than',
  'contains',
  'contains_all',
  'contains_any',
] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export type DraftConfig = Record<string, string | boolean>;

export type DraftTrigger = {
  id: string;
  service: string;
  type: string;
  config: DraftConfig;
};

export type DraftCondition = {
  id: string;
  left: string;
  op: ConditionOperator;
  right: string;
};

export type DraftReaction = {
  id: string;
  service: string;
  type: string;
  config: DraftConfig;
};

// A chain runs its reactions in order and may end in a condition, whose two
// branches are chains again. Branches never merge, so the draft is a tree.
export type DraftChain = {
  reactions: DraftReaction[];
  condition: DraftBranching | null;
};

export type DraftBranching = DraftCondition & {
  whenTrue: DraftChain;
  whenFalse: DraftChain;
};

export type Branch = 'true' | 'false';

/** The branches taken from the top chain to reach a chain; [] is the top. */
export type ChainPath = ReadonlyArray<Branch>;

export type WorkflowDraft = {
  name: string;
  enabled: boolean;
  trigger: DraftTrigger;
  chain: DraftChain;
};

export function createDefaultReaction(about: About, id: string): DraftReaction {
  const firstService = reactionServices(about)[0];
  const firstReaction = firstService?.reactions[0];
  return {
    id,
    service: firstService?.name ?? '',
    type: firstReaction?.type ?? '',
    config: defaultInputValues(firstReaction?.inputs ?? []),
  };
}

export function createInitialDraft(about: About): WorkflowDraft {
  const firstTriggerService = triggerServices(about)[0];
  const firstAction = firstTriggerService?.actions[0];

  return {
    name: '',
    enabled: true,
    trigger: {
      id: 'start',
      service: firstTriggerService?.name ?? '',
      type: firstAction?.type ?? '',
      config: defaultInputValues(firstAction?.inputs ?? []),
    },
    chain: {
      reactions: [createDefaultReaction(about, 'reaction_1')],
      condition: null,
    },
  };
}

/** First `${prefix}_N` not in use; with `bare`, the prefix alone if it is free. */
export function nextNodeId(
  prefix: string,
  used: ReadonlySet<string>,
  bare = false,
): string {
  if (bare && !used.has(prefix)) return prefix;
  let index = 1;
  while (used.has(`${prefix}_${index}`)) index++;
  return `${prefix}_${index}`;
}

export function chainReactions(chain: DraftChain): DraftReaction[] {
  const { condition } = chain;
  if (!condition) return [...chain.reactions];
  return [
    ...chain.reactions,
    ...chainReactions(condition.whenTrue),
    ...chainReactions(condition.whenFalse),
  ];
}

function chainConditions(chain: DraftChain): DraftBranching[] {
  const { condition } = chain;
  if (!condition) return [];
  return [
    condition,
    ...chainConditions(condition.whenTrue),
    ...chainConditions(condition.whenFalse),
  ];
}

export function activeNodeIds(draft: WorkflowDraft): Set<string> {
  return new Set([
    draft.trigger.id,
    ...chainReactions(draft.chain).map(r => r.id),
    ...chainConditions(draft.chain).map(c => c.id),
  ]);
}

export function chainAt(chain: DraftChain, path: ChainPath): DraftChain {
  let current = chain;
  for (const branch of path) {
    if (!current.condition) break;
    current =
      branch === 'true'
        ? current.condition.whenTrue
        : current.condition.whenFalse;
  }
  return current;
}

export function updateChainAt(
  chain: DraftChain,
  path: ChainPath,
  update: (chain: DraftChain) => DraftChain,
): DraftChain {
  if (path.length === 0) return update(chain);
  const { condition } = chain;
  if (!condition) return chain;
  const [branch, ...rest] = path;
  const key = branch === 'true' ? 'whenTrue' : 'whenFalse';
  return {
    ...chain,
    condition: {
      ...condition,
      [key]: updateChainAt(condition[key], rest, update),
    },
  };
}

/** Every chain of the tree, the top one first. */
export function chainPaths(
  chain: DraftChain,
  path: ChainPath = [],
): ChainPath[] {
  const { condition } = chain;
  if (!condition) return [path];
  return [
    path,
    ...chainPaths(condition.whenTrue, [...path, 'true']),
    ...chainPaths(condition.whenFalse, [...path, 'false']),
  ];
}

/** Takes a reaction out of its chain and appends it to the chain at `to`; its id is kept. */
export function moveReaction(
  chain: DraftChain,
  from: ChainPath,
  index: number,
  to: ChainPath,
): DraftChain {
  const reaction = chainAt(chain, from).reactions[index];
  if (!reaction) return chain;
  const without = updateChainAt(chain, from, c => ({
    ...c,
    reactions: c.reactions.filter((_, i) => i !== index),
  }));
  return updateChainAt(without, to, c => ({
    ...c,
    reactions: [...c.reactions, reaction],
  }));
}

/** Reactions that run before the chain at `path`: every reaction of its ancestor chains. */
export function reactionsBefore(
  chain: DraftChain,
  path: ChainPath,
): DraftReaction[] {
  const before: DraftReaction[] = [];
  let current = chain;
  for (const branch of path) {
    if (!current.condition) break;
    before.push(...current.reactions);
    current =
      branch === 'true'
        ? current.condition.whenTrue
        : current.condition.whenFalse;
  }
  return before;
}

export function serializeConfig(
  inputs: Field[] | undefined,
  draftConfig: DraftConfig,
): WorkflowNodeConfig {
  const config: WorkflowNodeConfig = {};
  for (const field of inputs ?? []) {
    const raw = draftConfig[field.key];
    if (field.type === 'boolean') {
      config[field.key] = Boolean(raw);
      continue;
    }
    const text = typeof raw === 'string' ? raw : '';
    if (text.trim() === '') {
      continue;
    }
    if (field.type === 'number' && !text.includes('{{')) {
      const parsed = Number(text.trim());
      config[field.key] = Number.isNaN(parsed) ? text : parsed;
    } else {
      config[field.key] = text;
    }
  }
  return config;
}

export function toWorkflowInput(
  draft: WorkflowDraft,
  about: About,
): WorkflowInput {
  const nodes: WorkflowNode[] = [];
  const edges: Edge[] = [];

  const triggerDef = findNodeByType(about, 'trigger', draft.trigger.type);
  nodes.push({
    id: draft.trigger.id,
    kind: 'trigger',
    type: draft.trigger.type,
    config: serializeConfig(triggerDef?.inputs, draft.trigger.config),
  });

  const emit = (chain: DraftChain, fromId: string, branch?: Branch) => {
    let prevId = fromId;
    let firstBranch = branch;
    const link = (toId: string) => {
      edges.push(
        firstBranch
          ? { from: prevId, to: toId, branch: firstBranch }
          : { from: prevId, to: toId },
      );
      firstBranch = undefined;
      prevId = toId;
    };

    for (const reaction of chain.reactions) {
      const def = findNodeByType(about, 'reaction', reaction.type);
      nodes.push({
        id: reaction.id,
        kind: 'reaction',
        type: reaction.type,
        config: serializeConfig(def?.inputs, reaction.config),
      });
      link(reaction.id);
    }

    const { condition } = chain;
    if (!condition) return;
    const condConfig: WorkflowNodeConfig = { op: condition.op };
    if (condition.left.trim() !== '') {
      condConfig.left = condition.left;
    }
    if (condition.right.trim() !== '') {
      condConfig.right = condition.right;
    }
    nodes.push({
      id: condition.id,
      kind: 'condition',
      type: 'compare',
      config: condConfig,
    });
    link(condition.id);
    emit(condition.whenTrue, condition.id, 'true');
    emit(condition.whenFalse, condition.id, 'false');
  };
  emit(draft.chain, draft.trigger.id);

  return {
    name: draft.name.trim(),
    enabled: draft.enabled,
    nodes,
    edges,
  };
}

function hydrateConfig(
  inputs: Field[] | undefined,
  rawConfig: WorkflowNodeConfig,
): DraftConfig {
  const existing: Record<string, string | boolean> = {};
  for (const [k, v] of Object.entries(rawConfig ?? {})) {
    existing[k] = typeof v === 'boolean' ? v : String(v);
  }
  if (!inputs) return existing;
  return defaultInputValues(inputs, existing);
}

function toDraftReaction(node: WorkflowNode, about: About): DraftReaction {
  const service = findServiceByNodeType(about, 'reaction', node.type);
  const def = findNodeByType(about, 'reaction', node.type);
  return {
    id: node.id,
    service: service?.name ?? node.type.split('.')[0] ?? '',
    type: node.type,
    config: hydrateConfig(def?.inputs, node.config),
  };
}

function toDraftCondition(node: WorkflowNode): DraftCondition {
  const rawOp = String(node.config?.op ?? 'equal');
  const op: ConditionOperator = (
    CONDITION_OPERATORS as readonly string[]
  ).includes(rawOp)
    ? (rawOp as ConditionOperator)
    : 'equal';
  return {
    id: node.id,
    left: String(node.config?.left ?? ''),
    op,
    right: String(node.config?.right ?? ''),
  };
}

export function fromWorkflow(workflow: Workflow, about: About): WorkflowDraft {
  const base = createInitialDraft(about);
  const nodeById = new Map(workflow.nodes.map(n => [n.id, n]));
  const triggerNode = workflow.nodes.find(n => n.kind === 'trigger');

  const trigger: DraftTrigger = triggerNode
    ? {
        id: triggerNode.id,
        service:
          findServiceByNodeType(about, 'trigger', triggerNode.type)?.name ??
          triggerNode.type.split('.')[0] ??
          base.trigger.service,
        type: triggerNode.type,
        config: hydrateConfig(
          findNodeByType(about, 'trigger', triggerNode.type)?.inputs,
          triggerNode.config,
        ),
      }
    : base.trigger;

  const visited = new Set<string>();
  const parseChain = (startId: string | undefined): DraftChain => {
    const reactions: DraftReaction[] = [];
    let currentId = startId;
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const node = nodeById.get(currentId);
      if (!node) break;
      if (node.kind === 'condition') {
        const nodeId = node.id;
        const start = (branch: Branch) =>
          workflow.edges.find(e => e.from === nodeId && e.branch === branch)
            ?.to;
        return {
          reactions,
          condition: {
            ...toDraftCondition(node),
            whenTrue: parseChain(start('true')),
            whenFalse: parseChain(start('false')),
          },
        };
      }
      if (node.kind !== 'reaction') break;
      reactions.push(toDraftReaction(node, about));
      currentId = workflow.edges.find(e => e.from === currentId)?.to;
    }
    return { reactions, condition: null };
  };

  const chain = parseChain(workflow.edges.find(e => e.from === trigger.id)?.to);
  return {
    ...base,
    name: workflow.name,
    enabled: workflow.enabled,
    trigger,
    chain: chain.reactions.length > 0 || chain.condition ? chain : base.chain,
  };
}
