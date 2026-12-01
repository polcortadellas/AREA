import { describe, expect, it } from 'vitest';

import type { About, LinkedService } from './model';
import {
  findUnlinkedWorkflowServices,
  formatServiceList,
  unlinkedOAuth2Services,
} from './unlinked';

const sampleAbout: About = {
  client: { host: '127.0.0.1' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'dummy',
        description: 'Local test service.',
        oauth2: false,
        actions: [
          {
            name: 'counter',
            type: 'dummy.counter',
            description: 'Counter.',
            inputs: [],
            outputs: [],
          },
        ],
        reactions: [
          {
            name: 'echo',
            type: 'dummy.echo',
            description: 'Echo.',
            inputs: [],
            outputs: [],
          },
        ],
      },
      {
        name: 'github',
        description: 'GitHub.',
        oauth2: true,
        actions: [
          {
            name: 'new_issue',
            type: 'github.new_issue',
            description: 'New issue.',
            inputs: [],
            outputs: [],
          },
        ],
        reactions: [
          {
            name: 'create_comment',
            type: 'github.create_comment',
            description: 'Comment.',
            inputs: [],
            outputs: [],
          },
        ],
      },
      {
        name: 'google',
        description: 'Google.',
        oauth2: true,
        actions: [],
        reactions: [
          {
            name: 'send_gmail',
            type: 'google.send_gmail',
            description: 'Send email.',
            inputs: [],
            outputs: [],
          },
        ],
      },
    ],
  },
};

const githubLinked: LinkedService[] = [
  {
    service: 'github',
    scopes: 'repo',
    linked_at: '2026-11-24T10:00:00Z',
  },
];

describe('unlinked OAuth2 service detection', () => {
  it('returns empty results while /about.json or /services is unavailable', () => {
    expect(unlinkedOAuth2Services(undefined, []).size).toBe(0);
    expect(unlinkedOAuth2Services(sampleAbout, undefined).size).toBe(0);
    expect(
      findUnlinkedWorkflowServices(sampleAbout, undefined, [
        { kind: 'trigger', type: 'github.new_issue' },
      ]),
    ).toEqual([]);
  });

  it('ignores non-OAuth2 services and condition nodes', () => {
    expect(
      findUnlinkedWorkflowServices(
        sampleAbout,
        [],
        [
          { kind: 'trigger', type: 'dummy.counter' },
          { kind: 'condition', type: 'compare' },
          { kind: 'reaction', type: 'dummy.echo' },
        ],
      ),
    ).toEqual([]);
  });

  it('returns deduplicated unlinked OAuth2 services in first-seen order', () => {
    expect(
      findUnlinkedWorkflowServices(
        sampleAbout,
        [],
        [
          { kind: 'trigger', type: 'github.new_issue' },
          { kind: 'reaction', type: 'github.create_comment' },
          { kind: 'reaction', type: 'google.send_gmail' },
        ],
      ),
    ).toEqual(['github', 'google']);
  });

  it('omits services already present in GET /services', () => {
    expect(
      findUnlinkedWorkflowServices(sampleAbout, githubLinked, [
        { kind: 'trigger', type: 'github.new_issue' },
        { kind: 'reaction', type: 'github.create_comment' },
      ]),
    ).toEqual([]);

    expect(
      findUnlinkedWorkflowServices(sampleAbout, githubLinked, [
        { kind: 'trigger', type: 'github.new_issue' },
        { kind: 'reaction', type: 'google.send_gmail' },
      ]),
    ).toEqual(['google']);
  });

  it('formats service lists with the provided conjunction', () => {
    expect(formatServiceList([], 'and')).toBe('');
    expect(formatServiceList(['github'], 'and')).toBe('github');
    expect(formatServiceList(['github', 'google'], 'and')).toBe(
      'github and google',
    );
    expect(formatServiceList(['github', 'google', 'spotify'], 'y')).toBe(
      'github, google y spotify',
    );
  });
});
