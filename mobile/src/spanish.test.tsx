import type { About, RunDetail, Workflow } from '@area/shared';
import { leftoverEnglish } from '@area/shared/testing/leftoverEnglish';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import App from './App';
import { i18n, setLanguage } from './i18n';
import { resources } from './i18n/resources';
import { clearToken, writeToken } from './storage/tokenStorage';
import { jsonResponse } from './testUtils';

const SERVER_URL = 'http://10.0.2.2:8080';

const about: About = {
  client: { host: '10.0.2.2' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'github',
        description: 'GitHub repositories and issues.',
        oauth2: true,
        actions: [
          {
            name: 'new_issue',
            type: 'github.new_issue',
            description: 'A new issue is opened in a repository.',
            inputs: [
              {
                key: 'repo',
                type: 'string',
                required: true,
                description: 'Repository, as owner/name.',
              },
            ],
            outputs: [],
          },
        ],
        reactions: [],
      },
      {
        name: 'dummy',
        description: 'Test service for development: makes no external calls.',
        oauth2: false,
        actions: [],
        reactions: [
          {
            name: 'echo',
            type: 'dummy.echo',
            description: 'Returns the message it receives.',
            inputs: [],
            outputs: [],
          },
        ],
      },
    ],
  },
};

const workflow: Workflow = {
  id: 'w1',
  name: 'Mi flujo',
  enabled: true,
  created_at: '2026-11-22T08:00:00Z',
  updated_at: '2026-11-22T08:00:00Z',
  nodes: [
    {
      id: 'start',
      kind: 'trigger',
      type: 'github.new_issue',
      config: { repo: 'a/b' },
    },
    { id: 'answer', kind: 'reaction', type: 'dummy.echo', config: {} },
    { id: 'later', kind: 'reaction', type: 'dummy.echo', config: {} },
  ],
  edges: [
    { from: 'start', to: 'answer' },
    { from: 'answer', to: 'later' },
  ],
};

const run: RunDetail = {
  id: 'aaaa1111-1111-4111-8111-111111111111',
  workflow_id: 'w1',
  status: 'FAILED',
  created_at: '2026-11-22T08:00:00Z',
  started_at: '2026-11-22T08:00:01Z',
  finished_at: '2026-11-22T08:00:02.450Z',
  error: 'node answer: github: the account is not linked',
  trigger_payload: {},
  steps: [
    {
      node_id: 'start',
      status: 'SUCCEEDED',
      attempt: 1,
      started_at: '2026-11-22T08:00:01Z',
      finished_at: '2026-11-22T08:00:01Z',
      next_retry_at: null,
      output: { number: 1 },
      error: null,
    },
    {
      node_id: 'answer',
      status: 'FAILED',
      attempt: 1,
      started_at: '2026-11-22T08:00:01Z',
      finished_at: '2026-11-22T08:00:02.450Z',
      next_retry_at: null,
      output: null,
      error: 'github: the account is not linked',
    },
    {
      node_id: 'later',
      status: 'SKIPPED',
      attempt: 0,
      started_at: null,
      finished_at: null,
      next_retry_at: null,
      output: null,
      error: null,
    },
  ],
};

function mockApi() {
  globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const path = url.slice(SERVER_URL.length).split('?')[0];
    if (path === '/auth/login') {
      return jsonResponse(401, { error: 'invalid_credentials' });
    }
    if (init?.method === 'PATCH') {
      return jsonResponse(500, { error: 'internal_error' });
    }
    const answers: Record<string, unknown> = {
      '/about.json': about,
      '/auth/me': { id: 'u1', email: 'alice@example.com' },
      '/services': [],
      '/workflows': [workflow],
      '/workflows/w1': workflow,
      '/workflows/w1/runs': [run],
      [`/runs/${run.id}`]: run,
    };
    return path in answers
      ? jsonResponse(200, answers[path])
      : jsonResponse(404, { error: 'not_found' });
  }) as jest.Mock;
}

const findEnglish = leftoverEnglish(
  resources.en.common,
  resources.es.common,
  about.server.services.flatMap(service => [
    service.description,
    ...[...service.actions, ...service.reactions].map(n => n.description),
  ]),
);

type JsonNode =
  | string
  | { props: Record<string, unknown>; children: JsonNode[] | null }
  | null;

/** Every text a user can see or TalkBack can read. */
function textsOf(node: JsonNode | JsonNode[]): string[] {
  if (node === null) return [];
  if (Array.isArray(node)) return node.flatMap(textsOf);
  if (typeof node === 'string') return [node];
  // The name of a language stays in that language.
  if (node.props.accessibilityRole === 'radio') return [];
  const children = node.children ?? [];
  const props = [
    'accessibilityLabel',
    'aria-label',
    'accessibilityHint',
    'placeholder',
  ].flatMap(name => {
    const value = node.props[name];
    return typeof value === 'string' ? [value] : [];
  });
  // {a}{b} in one <Text> arrives as several strings but reads as one.
  const own = children.filter(child => typeof child === 'string').join('');
  return [
    ...props,
    own,
    ...children.flatMap(child =>
      typeof child === 'string' ? [] : textsOf(child),
    ),
  ];
}

const leftovers = () =>
  findEnglish(textsOf(screen.toJSON() as unknown as JsonNode));

/** Switches the screen being shown, which must start in English. */
async function switchToSpanish() {
  expect(leftovers()).not.toEqual([]);
  await act(() => setLanguage('es'));
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
  await clearToken();
  await i18n.changeLanguage('en');
  mockApi();
});

describe('switching to Spanish leaves no English', () => {
  it('on the login screen and its errors', async () => {
    await render(<App />);
    await fireEvent.press(await screen.findByTestId('login-submit'));
    await switchToSpanish();
    expect(leftovers()).toEqual([]);

    await fireEvent.changeText(screen.getByTestId('login-email'), 'a@b.co');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'wrong');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByTestId('login-error')).toHaveTextContent(
      'Correo o contraseña incorrectos.',
    );
    expect(leftovers()).toEqual([]);
  });

  it('on the workflow list, including a message already shown', async () => {
    await writeToken('valid-jwt');
    await render(<App />);
    await fireEvent.press(await screen.findByTestId('workflow-toggle-w1'));
    expect(await screen.findByTestId('workflows-feedback')).toHaveTextContent(
      'Could not update “Mi flujo”.',
    );

    await switchToSpanish();

    expect(screen.getByTestId('workflows-feedback')).toHaveTextContent(
      'No se pudo actualizar “Mi flujo”.',
    );
    expect(leftovers()).toEqual([]);
  });

  it('on the workflow and run details', async () => {
    await writeToken('valid-jwt');
    await render(<App />);
    await fireEvent.press(await screen.findByTestId('workflow-open-w1'));
    await screen.findByTestId(`run-row-${run.id}`);
    await switchToSpanish();
    expect(leftovers()).toEqual([]);

    await fireEvent.press(screen.getByRole('tab', { name: 'Pasos del flujo' }));
    expect(screen.getByText('GitHub · Nueva incidencia')).toBeOnTheScreen();
    expect(leftovers()).toEqual([]);

    await fireEvent.press(
      screen.getByRole('tab', { name: 'Ejecuciones recientes' }),
    );
    await fireEvent.press(screen.getByTestId(`run-row-${run.id}`));
    expect(
      await screen.findByTestId('run-step-error-answer'),
    ).toHaveTextContent(
      'Error del paso: GitHub no está vinculado. Vincúlalo en la página Servicios.',
    );
    expect(screen.getAllByText(/1,45 s/)).not.toHaveLength(0);
    expect(leftovers()).toEqual([]);
  });

  it('on the services and settings tabs', async () => {
    await writeToken('valid-jwt');
    await render(<App />);
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Services/ }),
    );
    await screen.findByTestId('service-github');
    await switchToSpanish();
    expect(screen.getByText('Pruebas')).toBeOnTheScreen();
    expect(leftovers()).toEqual([]);

    await fireEvent.press(screen.getByRole('button', { name: /^Ajustes/ }));
    await screen.findByTestId('settings-email');
    expect(leftovers()).toEqual([]);
  });
});
