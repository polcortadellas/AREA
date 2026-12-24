import { describe, expect, it } from 'vitest';

import { nodeTitle, serviceMonogram, summarizeRecord } from './display';
import { humanizeKey } from './humanize';
import { serviceDisplayName } from './localize';
import type { About } from './model';

const about = {
  client: { host: '127.0.0.1' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'github',
        description: '',
        oauth2: true,
        actions: [
          {
            name: 'new_pr',
            type: 'github.new_pr',
            description: '',
            inputs: [],
            outputs: [],
          },
        ],
        reactions: [],
      },
    ],
  },
} satisfies About;

describe('display names', () => {
  it('turns catalogue keys into labels', () => {
    expect(humanizeKey('send_message')).toBe('Send message');
    expect(humanizeKey('webhook_url')).toBe('Webhook URL');
    expect(humanizeKey('ci_failed')).toBe('CI failed');
    expect(serviceDisplayName('github', 'en')).toBe('GitHub');
    expect(serviceDisplayName('openweather', 'en')).toBe('Openweather');
    expect(serviceMonogram('openweather')).toBe('OP');
  });

  it('names a node from /about.json and falls back to its raw type', () => {
    expect(
      nodeTitle(about, { kind: 'trigger', type: 'github.new_pr' }, 'en'),
    ).toEqual({ service: 'github', title: 'GitHub · New PR' });
    expect(
      nodeTitle(about, { kind: 'trigger', type: 'github.new_pr' }, 'es'),
    ).toEqual({ service: 'github', title: 'GitHub · Nueva PR' });
    expect(
      nodeTitle(about, { kind: 'reaction', type: 'gone.node' }, 'en'),
    ).toEqual({
      title: 'gone.node',
    });
    expect(
      nodeTitle(undefined, { kind: 'trigger', type: 'github.new_pr' }, 'en'),
    ).toEqual({ title: 'github.new_pr' });
  });

  it('summarizes a record on one line and shortens long values', () => {
    expect(summarizeRecord({ number: 128, title: 'Crash' })).toBe(
      'number: 128 · title: "Crash"',
    );
    expect(summarizeRecord({ body: 'x'.repeat(200) }).length).toBeLessThan(100);
  });
});
