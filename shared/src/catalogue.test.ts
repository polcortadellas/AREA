import { describe, expect, it } from 'vitest';

import {
  appendKeyToken,
  buildUpstreamOutputs,
  defaultInputValues,
  findNodeByType,
  findNodeDefinition,
  findServiceByName,
  findServiceByNodeType,
  reactionServices,
  triggerServices,
} from './catalogue';
import type { About } from './model';

const sampleAbout: About = {
  client: { host: '127.0.0.1' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'github',
        description: 'GitHub events and actions.',
        oauth2: true,
        actions: [
          {
            name: 'new_issue',
            type: 'github.new_issue',
            description: 'Triggers when a new issue is created.',
            inputs: [
              {
                key: 'repo',
                type: 'string',
                required: true,
                description: 'owner/repo',
              },
            ],
            outputs: [
              {
                key: 'title',
                type: 'string',
                required: true,
                description: 'Issue title',
              },
            ],
          },
        ],
        reactions: [],
      },
      {
        name: 'discord',
        description: 'Discord webhooks.',
        oauth2: false,
        actions: [],
        reactions: [
          {
            name: 'send_message',
            type: 'discord.send_message',
            description: 'Posts a message.',
            inputs: [
              {
                key: 'content',
                type: 'string',
                required: true,
                description: 'Message body',
              },
              {
                key: 'tts',
                type: 'boolean',
                required: false,
                description: 'Text-to-speech',
              },
            ],
            outputs: [
              {
                key: 'message_id',
                type: 'string',
                required: true,
                description: 'Sent message ID',
              },
            ],
          },
        ],
      },
    ],
  },
};

describe('shared /about.json catalogue helpers', () => {
  it('filters trigger and reaction services', () => {
    expect(triggerServices(sampleAbout).map(s => s.name)).toEqual(['github']);
    expect(reactionServices(sampleAbout).map(s => s.name)).toEqual(['discord']);
  });

  it('finds services and node definitions by name or type', () => {
    expect(findServiceByName(sampleAbout, 'github')?.oauth2).toBe(true);
    expect(
      findServiceByNodeType(sampleAbout, 'reaction', 'discord.send_message')
        ?.name,
    ).toBe('discord');
    expect(
      findNodeByType(sampleAbout, 'trigger', 'github.new_issue')?.name,
    ).toBe('new_issue');

    const match = findNodeDefinition(sampleAbout, {
      kind: 'reaction',
      type: 'discord.send_message',
    });
    expect(match?.service.name).toBe('discord');
    expect(match?.nodeDef.name).toBe('send_message');

    expect(
      findNodeDefinition(sampleAbout, { kind: 'condition', type: 'compare' }),
    ).toBeUndefined();
    expect(
      findNodeDefinition(undefined, {
        kind: 'trigger',
        type: 'github.new_issue',
      }),
    ).toBeUndefined();
  });

  it('builds default input values, upstream outputs, and key tokens', () => {
    const reaction = findNodeByType(
      sampleAbout,
      'reaction',
      'discord.send_message',
    )!;
    expect(defaultInputValues(reaction.inputs)).toEqual({
      content: '',
      tts: false,
    });

    const outputs = buildUpstreamOutputs(sampleAbout, 'github.new_issue', [
      { id: 'step_1', type: 'discord.send_message' },
    ]);
    expect(outputs.map(o => o.token)).toEqual([
      '{{ trigger.title }}',
      '{{ step_1.message_id }}',
    ]);

    expect(appendKeyToken('', '{{ trigger.title }}')).toBe(
      '{{ trigger.title }}',
    );
    expect(appendKeyToken('Issue:', '{{ trigger.title }}')).toBe(
      'Issue: {{ trigger.title }}',
    );
  });
});
