import { describe, expect, it } from 'vitest';

import type { Edge, WorkflowNode } from './model';
import {
  computeWorkflowStats,
  filterWorkflows,
  orderWorkflowNodes,
} from './workflows';

describe('shared workflow helpers', () => {
  const workflows = [
    { id: '1', name: 'Notify Discord on GitHub issue', enabled: true },
    { id: '2', name: 'Nightly digest', enabled: false },
    { id: '3', name: 'Discord forum releases', enabled: true },
  ];

  it('computes total, active, and paused counts', () => {
    expect(computeWorkflowStats(workflows)).toEqual({
      total: 3,
      active: 2,
      paused: 1,
    });
    expect(computeWorkflowStats([])).toEqual({
      total: 0,
      active: 0,
      paused: 0,
    });
  });

  it('filters workflows by status and search query', () => {
    expect(filterWorkflows(workflows, { status: 'all' })).toHaveLength(3);
    expect(
      filterWorkflows(workflows, { status: 'active' }).map(w => w.id),
    ).toEqual(['1', '3']);
    expect(
      filterWorkflows(workflows, { status: 'paused' }).map(w => w.id),
    ).toEqual(['2']);
    expect(
      filterWorkflows(workflows, { status: 'all', query: '  discord ' }).map(
        w => w.id,
      ),
    ).toEqual(['1', '3']);
    expect(
      filterWorkflows(workflows, { status: 'paused', query: 'discord' }),
    ).toEqual([]);
  });

  it('orders workflow nodes from trigger with true branch before false and preserves branch tags', () => {
    const nodes: WorkflowNode[] = [
      { id: 'r_false', kind: 'reaction', type: 'dummy.echo', config: {} },
      { id: 'c', kind: 'condition', type: 'condition', config: {} },
      { id: 'r_true', kind: 'reaction', type: 'discord.send', config: {} },
      { id: 't', kind: 'trigger', type: 'github.new_issue', config: {} },
    ];
    const edges: Edge[] = [
      { from: 't', to: 'c' },
      { from: 'c', to: 'r_false', branch: 'false' },
      { from: 'c', to: 'r_true', branch: 'true' },
    ];

    const ordered = orderWorkflowNodes(nodes, edges);
    expect(ordered.map(s => ({ id: s.node.id, branch: s.branch }))).toEqual([
      { id: 't', branch: undefined },
      { id: 'c', branch: undefined },
      { id: 'r_true', branch: 'true' },
      { id: 'r_false', branch: 'false' },
    ]);
  });
});
