import { describe, expect, it } from 'vitest';

import { mockAbout } from '@/mocks/handlers/about';
import { ApiError } from '@/shared/api/http';
import {
  appendKeyToken,
  buildUpstreamOutputs,
  reactionServices,
  triggerServices,
} from '@area/shared';
import { extractWorkflowProblems } from './errors';
import {
  activeNodeIds,
  createDefaultReaction,
  createInitialDraft,
  fromWorkflow,
  chainPaths,
  moveReaction,
  nextNodeId,
  reactionsBefore,
  toWorkflowInput,
} from './workflowGraph';

describe('workflow builder catalogue & graph model', () => {
  it('filters trigger and reaction services dynamically from /about.json', () => {
    // Discord only exposes reactions in mockAbout, so it must not appear as a trigger service.
    expect(triggerServices(mockAbout).map(s => s.name)).toEqual([
      'dummy',
      'github',
    ]);
    expect(reactionServices(mockAbout).map(s => s.name)).toEqual([
      'dummy',
      'github',
      'discord',
    ]);
  });

  it('builds a linear workflow with >= 4 chained reactions and upstream key mappings', () => {
    const draft = createInitialDraft(mockAbout);
    draft.name = 'Five step echo chain';
    draft.chain.reactions = [
      'reaction_1',
      'reaction_2',
      'reaction_3',
      'reaction_4',
    ].map((id, idx) => ({
      ...createDefaultReaction(mockAbout, id),
      config: {
        message:
          idx === 0
            ? 'Count {{ trigger.count }}'
            : `From prev {{ reaction_${idx}.message }}`,
      },
    }));

    const input = toWorkflowInput(draft, mockAbout);

    expect(input.name).toBe('Five step echo chain');
    expect(input.nodes).toHaveLength(5);
    expect(input.edges).toEqual([
      { from: 'start', to: 'reaction_1' },
      { from: 'reaction_1', to: 'reaction_2' },
      { from: 'reaction_2', to: 'reaction_3' },
      { from: 'reaction_3', to: 'reaction_4' },
    ]);

    const upstreamForFourth = buildUpstreamOutputs(
      mockAbout,
      draft.trigger.type,
      draft.chain.reactions.slice(0, 3),
    );
    expect(upstreamForFourth.map(o => o.token)).toEqual([
      '{{ trigger.count }}',
      '{{ reaction_1.message }}',
      '{{ reaction_2.message }}',
      '{{ reaction_3.message }}',
    ]);
  });

  it('builds a branched condition workflow and round-trips through fromWorkflow', () => {
    const draft = createInitialDraft(mockAbout);
    draft.name = 'Branch on count';
    const condition = {
      id: 'condition',
      left: '{{ trigger.count }}',
      op: 'greater_than' as const,
      right: '3',
    };
    draft.chain = {
      reactions: [],
      condition: {
        ...condition,
        whenTrue: {
          reactions: [
            {
              ...createDefaultReaction(mockAbout, 'true_1'),
              config: { message: 'Big {{ trigger.count }}' },
            },
            {
              ...createDefaultReaction(mockAbout, 'true_2'),
              config: { message: 'After {{ true_1.message }}' },
            },
          ],
          condition: null,
        },
        whenFalse: {
          reactions: [
            {
              ...createDefaultReaction(mockAbout, 'false_1'),
              config: { message: 'Small {{ trigger.count }}' },
            },
          ],
          condition: null,
        },
      },
    };

    const input = toWorkflowInput(draft, mockAbout);

    expect(input.edges).toEqual([
      { from: 'start', to: 'condition' },
      { from: 'condition', to: 'true_1', branch: 'true' },
      { from: 'true_1', to: 'true_2' },
      { from: 'condition', to: 'false_1', branch: 'false' },
    ]);

    const restored = fromWorkflow(
      {
        ...input,
        id: 'wf-1',
        enabled: true,
        created_at: '2026-11-22T10:00:00Z',
        updated_at: '2026-11-22T10:00:00Z',
      },
      mockAbout,
    );
    expect(restored.chain).toEqual(draft.chain);
    expect(nextNodeId('true', activeNodeIds(restored))).toBe('true_3');
    expect(nextNodeId('condition', activeNodeIds(restored), true)).toBe(
      'condition_1',
    );
    expect(appendKeyToken('Alert:', '{{ trigger.count }}')).toBe(
      'Alert: {{ trigger.count }}',
    );
  });

  it('puts reactions before a condition and nests a condition in a branch', () => {
    const echo = (id: string, message: string) => ({
      ...createDefaultReaction(mockAbout, id),
      config: { message },
    });
    const draft = createInitialDraft(mockAbout);
    draft.name = 'Nested';
    // trigger -> reaction_1 -> condition ? (true_1 -> condition_1 ? true_2 : false_2) : false_1
    draft.chain = {
      reactions: [echo('reaction_1', 'Count {{ trigger.count }}')],
      condition: {
        id: 'condition',
        left: '{{ reaction_1.message }}',
        op: 'contains_any',
        right: '1,2',
        whenTrue: {
          reactions: [echo('true_1', 'small')],
          condition: {
            id: 'condition_1',
            left: '{{ trigger.count }}',
            op: 'equal',
            right: '1',
            whenTrue: { reactions: [echo('true_2', 'one')], condition: null },
            whenFalse: { reactions: [echo('false_2', 'two')], condition: null },
          },
        },
        whenFalse: { reactions: [echo('false_1', 'big')], condition: null },
      },
    };

    const input = toWorkflowInput(draft, mockAbout);
    expect(input.edges).toEqual([
      { from: 'start', to: 'reaction_1' },
      { from: 'reaction_1', to: 'condition' },
      { from: 'condition', to: 'true_1', branch: 'true' },
      { from: 'true_1', to: 'condition_1' },
      { from: 'condition_1', to: 'true_2', branch: 'true' },
      { from: 'condition_1', to: 'false_2', branch: 'false' },
      { from: 'condition', to: 'false_1', branch: 'false' },
    ]);
    expect([...activeNodeIds(draft)].sort()).toEqual(
      input.nodes.map(n => n.id).sort(),
    );
    // The inner branch sees every reaction of the chains above it.
    expect(
      reactionsBefore(draft.chain, ['true', 'false']).map(r => r.id),
    ).toEqual(['reaction_1', 'true_1']);

    const restored = fromWorkflow(
      {
        ...input,
        id: 'wf-2',
        enabled: true,
        created_at: '2026-11-29T10:00:00Z',
        updated_at: '2026-11-29T10:00:00Z',
      },
      mockAbout,
    );
    expect(restored.chain).toEqual(draft.chain);

    expect(chainPaths(draft.chain)).toEqual([
      [],
      ['true'],
      ['true', 'true'],
      ['true', 'false'],
      ['false'],
    ]);
    // reaction_1 goes to the end of the inner False branch and keeps its id.
    const moved = moveReaction(draft.chain, [], 0, ['true', 'false']);
    expect(moved.reactions).toEqual([]);
    expect(
      moved.condition?.whenTrue.condition?.whenFalse.reactions.map(r => r.id),
    ).toEqual(['false_2', 'reaction_1']);
  });

  it('maps HTTP 422 problems to the offending step and field', () => {
    const draft = createInitialDraft(mockAbout);
    const error = new ApiError(422, {
      error: 'invalid_workflow',
      problems: [
        {
          node: 'reaction_1',
          message: '"message": node "trigger" does not declare output "nope"',
        },
        {
          message: 'a workflow has at most one condition, found 2',
        },
      ],
    });

    const parsed = extractWorkflowProblems(error, activeNodeIds(draft));

    expect(parsed.bannerKey).toBe('builder.errors.workflowProblems');
    expect(parsed.byNode.reaction_1).toEqual([
      '"message": node "trigger" does not declare output "nope"',
    ]);
    expect(parsed.byField.reaction_1?.message).toEqual([
      '"message": node "trigger" does not declare output "nope"',
    ]);
    expect(parsed.global).toEqual([
      {
        node: undefined,
        message: 'a workflow has at most one condition, found 2',
      },
    ]);
  });
});
