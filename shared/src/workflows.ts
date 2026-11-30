import type { Edge, WorkflowNode, WorkflowSummary } from './model';

/** How often clients poll the workflow list while visible. */
export const WORKFLOWS_POLL_INTERVAL_MS = 5_000;

/** How often clients poll runs / run details while a run is still in progress. */
export const ACTIVE_RUN_POLL_INTERVAL_MS = 3_000;

export type WorkflowStatusFilter = 'all' | 'active' | 'paused';

export type WorkflowStats = {
  total: number;
  active: number;
  paused: number;
};

export type OrderedWorkflowStep = {
  node: WorkflowNode;
  branch?: 'true' | 'false';
};

export function computeWorkflowStats(
  workflows: ReadonlyArray<Pick<WorkflowSummary, 'enabled'>>,
): WorkflowStats {
  const active = workflows.filter(wf => wf.enabled).length;
  return {
    total: workflows.length,
    active,
    paused: workflows.length - active,
  };
}

export function filterWorkflows<
  T extends Pick<WorkflowSummary, 'name' | 'enabled'>,
>(
  workflows: ReadonlyArray<T>,
  filters: { status: WorkflowStatusFilter; query?: string },
): T[] {
  const query = (filters.query ?? '').trim().toLowerCase();
  return workflows.filter(wf => {
    if (filters.status === 'active' && !wf.enabled) return false;
    if (filters.status === 'paused' && wf.enabled) return false;
    if (query && !wf.name.toLowerCase().includes(query)) return false;
    return true;
  });
}

function buildOutgoingEdges(edges: ReadonlyArray<Edge>): Map<string, Edge[]> {
  const outgoing = new Map<string, Edge[]>();
  for (const edge of edges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge);
    outgoing.set(edge.from, list);
  }
  for (const list of outgoing.values()) {
    list.sort((a, b) => {
      if (a.branch === b.branch) return a.to.localeCompare(b.to);
      if (a.branch === 'true') return -1;
      if (b.branch === 'true') return 1;
      return (a.branch ?? '').localeCompare(b.branch ?? '');
    });
  }
  return outgoing;
}

/**
 * Traverses a workflow tree from its trigger node (true branch before false)
 * and returns a map of `node.id -> traversalIndex`.
 */
export function computeGraphOrder(
  nodes: ReadonlyArray<WorkflowNode>,
  edges: ReadonlyArray<Edge>,
): Map<string, number> {
  const order = new Map<string, number>();
  const trigger = nodes.find(n => n.kind === 'trigger');
  if (!trigger) return order;

  const outgoing = buildOutgoingEdges(edges);

  const visit = (id: string) => {
    if (order.has(id)) return;
    order.set(id, order.size);
    for (const edge of outgoing.get(id) ?? []) {
      visit(edge.to);
    }
  };

  visit(trigger.id);
  for (const node of nodes) {
    if (!order.has(node.id)) {
      order.set(node.id, order.size);
    }
  }
  return order;
}

/**
 * Returns workflow nodes in execution order (trigger first, true branch before
 * false), tagging each direct branch target with its incoming condition branch.
 */
export function orderWorkflowNodes(
  nodes: ReadonlyArray<WorkflowNode>,
  edges: ReadonlyArray<Edge>,
): OrderedWorkflowStep[] {
  if (nodes.length === 0) return [];

  const byId = new Map<string, WorkflowNode>(nodes.map(n => [n.id, n]));
  const trigger = nodes.find(n => n.kind === 'trigger');
  if (!trigger) {
    return nodes.map(node => ({ node }));
  }

  const outgoing = buildOutgoingEdges(edges);
  const visited = new Set<string>();
  const result: OrderedWorkflowStep[] = [];

  const visit = (id: string, branch?: 'true' | 'false') => {
    if (visited.has(id)) return;
    const node = byId.get(id);
    if (!node) return;
    visited.add(id);
    result.push(branch ? { node, branch } : { node });
    for (const edge of outgoing.get(id) ?? []) {
      visit(edge.to, edge.branch);
    }
  };

  visit(trigger.id);
  for (const node of nodes) {
    if (!visited.has(node.id)) {
      visited.add(node.id);
      result.push({ node });
    }
  }
  return result;
}
