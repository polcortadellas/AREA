import type { About, LinkedService, Workflow } from '@area/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import App from '../../App';
import { i18n } from '../../i18n';
import { clearToken, writeToken } from '../../storage/tokenStorage';
import { jsonResponse } from '../../testUtils';
import { WORKFLOWS_POLL_INTERVAL_MS } from './useWorkflows';
import type { WorkflowSummary } from './WorkflowList';

const SERVER_URL = 'http://10.0.2.2:8080';

const emptyAbout: About = {
  client: { host: '10.0.2.2' },
  server: { schema_version: 1, current_time: 0, services: [] },
};

const workflows: WorkflowSummary[] = [
  {
    id: 'wf-1',
    name: 'Echo every count',
    enabled: true,
    created_at: '2026-11-29T10:00:00Z',
    updated_at: '2026-11-29T10:00:00Z',
  },
  {
    id: 'wf-2',
    name: 'Nightly digest',
    enabled: false,
    created_at: '2026-11-28T10:00:00Z',
    updated_at: '2026-11-28T10:00:00Z',
  },
];

/**
 * Serves `/auth/me` and answers `/workflows` with each given response in turn,
 * repeating the last one.
 */
function mockApi(...workflowResponses: Response[]) {
  let calls = 0;
  globalThis.fetch = jest.fn(async (url: string) => {
    if (url.endsWith('/workflows')) {
      return workflowResponses[Math.min(calls++, workflowResponses.length - 1)];
    }
    if (url.endsWith('/about.json')) {
      return jsonResponse(200, emptyAbout);
    }
    if (url.endsWith('/services')) {
      return jsonResponse(200, []);
    }
    return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
  }) as jest.Mock;
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
  await clearToken();
  await writeToken('valid-jwt');
  await i18n.changeLanguage('en');
});

describe('WorkflowList', () => {
  it('lists workflows with their name and active state', async () => {
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    expect(
      await screen.findByLabelText('Echo every count, Active'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Nightly digest, Paused')).toBeOnTheScreen();
    expect(screen.getByTestId('workflows-list')).toBeOnTheScreen();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/workflows`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer valid-jwt' }),
      }),
    );
  });

  it('shows an empty state when the user has no workflows', async () => {
    mockApi(jsonResponse(200, []));

    await render(<App />);

    expect(
      await screen.findByText(
        'You have no workflows yet. Create one from the web app.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('workflows-list')).not.toBeOnTheScreen();
  });

  it('shows an error when the request fails and recovers on retry', async () => {
    mockApi(
      jsonResponse(500, { error: 'internal' }),
      jsonResponse(200, workflows),
    );

    await render(<App />);

    expect(
      await screen.findByRole('alert', {
        name: 'Could not load your workflows. The server answered with an error (HTTP 500).',
      }),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByLabelText('Echo every count, Active'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
  });

  it('is translated into Spanish', async () => {
    await i18n.changeLanguage('es');
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Flujos de trabajo' }),
    ).toBeOnTheScreen();
    expect(
      await screen.findByLabelText('Echo every count, Activo'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Nightly digest, En pausa')).toBeOnTheScreen();
  });

  it('polls for workflow changes while visible and keeps data on transient errors', async () => {
    jest.useFakeTimers({
      doNotFake: ['setTimeout', 'clearTimeout', 'nextTick', 'setImmediate'],
    });
    const updatedWorkflows: WorkflowSummary[] = [
      { ...workflows[0], enabled: false },
      workflows[1],
      {
        id: 'wf-3',
        name: 'GitHub to Discord',
        enabled: true,
        created_at: '2026-11-30T10:00:00Z',
        updated_at: '2026-11-30T10:00:00Z',
      },
    ];
    mockApi(
      jsonResponse(200, workflows),
      jsonResponse(500, { error: 'transient' }),
      jsonResponse(200, updatedWorkflows),
    );

    await render(<App />);

    expect(
      await screen.findByLabelText('Echo every count, Active'),
    ).toBeOnTheScreen();

    // A transient background failure does not replace already loaded workflows.
    await act(async () => {
      jest.advanceTimersByTime(WORKFLOWS_POLL_INTERVAL_MS);
    });
    expect(screen.getByLabelText('Echo every count, Active')).toBeOnTheScreen();
    expect(screen.queryByTestId('workflows-error')).not.toBeOnTheScreen();

    // Next poll picks up the edited and newly created workflows.
    await act(async () => {
      jest.advanceTimersByTime(WORKFLOWS_POLL_INTERVAL_MS);
    });
    expect(
      await screen.findByLabelText('Echo every count, Paused'),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText('GitHub to Discord, Active'),
    ).toBeOnTheScreen();
  });

  it('pauses polling in the background and refreshes when the app becomes active', async () => {
    jest.useFakeTimers({
      doNotFake: ['setTimeout', 'clearTimeout', 'nextTick', 'setImmediate'],
    });
    const appStateListeners: Array<(state: AppStateStatus) => void> = [];
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((type, listener) => {
        if (type === 'change') {
          appStateListeners.push(listener);
        }
        return { remove: jest.fn() };
      });
    const emitAppState = (state: AppStateStatus) => {
      appStateListeners.forEach(listener => listener(state));
    };

    const renamed: WorkflowSummary[] = [
      { ...workflows[0], name: 'Renamed from web' },
    ];
    mockApi(jsonResponse(200, workflows), jsonResponse(200, renamed));

    await render(<App />);
    expect(
      await screen.findByLabelText('Echo every count, Active'),
    ).toBeOnTheScreen();

    const workflowCalls = () =>
      (globalThis.fetch as jest.Mock).mock.calls.filter(([url]: [string]) =>
        url.endsWith('/workflows'),
      ).length;
    expect(workflowCalls()).toBe(1);

    // Backgrounding pauses polling.
    await act(async () => {
      emitAppState('background');
    });
    await act(async () => {
      jest.advanceTimersByTime(WORKFLOWS_POLL_INTERVAL_MS * 3);
    });
    expect(workflowCalls()).toBe(1);

    // Returning to foreground refreshes immediately.
    await act(async () => {
      emitAppState('active');
    });
    expect(
      await screen.findByLabelText('Renamed from web, Active'),
    ).toBeOnTheScreen();
    expect(workflowCalls()).toBe(2);
  });

  it('refreshes workflows on pull-to-refresh', async () => {
    const updated: WorkflowSummary[] = [{ ...workflows[0], enabled: false }];
    mockApi(jsonResponse(200, workflows), jsonResponse(200, updated));

    await render(<App />);
    expect(
      await screen.findByLabelText('Echo every count, Active'),
    ).toBeOnTheScreen();

    const scroll = screen.getByTestId('home-screen');
    await act(async () => {
      await scroll.props.refreshControl.props.onRefresh();
    });

    expect(
      await screen.findByLabelText('Echo every count, Paused'),
    ).toBeOnTheScreen();
    expect(
      screen.queryByLabelText('Nightly digest, Paused'),
    ).not.toBeOnTheScreen();
  });

  it('toggles a workflow active/paused via PATCH and rolls back with an alert on failure', async () => {
    let failPatch = false;
    globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/workflows/wf-1') && init?.method === 'PATCH') {
        if (failPatch) {
          return jsonResponse(500, { error: 'internal_error' });
        }
        const patch = JSON.parse(String(init.body)) as { enabled: boolean };
        const updated: Workflow = {
          ...workflows[0],
          enabled: patch.enabled,
          nodes: [],
          edges: [],
        };
        return jsonResponse(200, updated);
      }
      if (url.endsWith('/workflows')) {
        return jsonResponse(200, workflows);
      }
      if (url.endsWith('/about.json')) {
        return jsonResponse(200, emptyAbout);
      }
      if (url.endsWith('/services')) {
        return jsonResponse(200, []);
      }
      return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
    }) as jest.Mock;

    await render(<App />);

    const toggle = await screen.findByRole('switch', {
      name: 'Active state for Echo every count',
    });
    expect(toggle).toBeChecked();

    await fireEvent.press(toggle);

    expect(
      await screen.findByText('“Echo every count” paused.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('workflow-toggle-wf-1')).not.toBeChecked();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/workflows/wf-1`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ enabled: false }),
      }),
    );

    // Failed PATCH rolls back to the previous enabled state and shows an alert.
    failPatch = true;
    await fireEvent.press(screen.getByTestId('workflow-toggle-wf-1'));

    expect(
      await screen.findByRole('alert', {
        name: 'Could not update “Echo every count”.',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('workflow-toggle-wf-1')).not.toBeChecked();
  });

  it('filters workflows by All, Active, and Paused', async () => {
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    expect(await screen.findByText('All (2)')).toBeOnTheScreen();
    expect(screen.getByText('Active (1)')).toBeOnTheScreen();
    expect(screen.getByText('Paused (1)')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('workflows-filter-active'));
    expect(screen.getByLabelText('Echo every count, Active')).toBeOnTheScreen();
    expect(
      screen.queryByLabelText('Nightly digest, Paused'),
    ).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('workflows-filter-paused'));
    expect(screen.getByLabelText('Nightly digest, Paused')).toBeOnTheScreen();
    expect(
      screen.queryByLabelText('Echo every count, Active'),
    ).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('workflows-filter-all'));
    expect(screen.getByLabelText('Echo every count, Active')).toBeOnTheScreen();
    expect(screen.getByLabelText('Nightly digest, Paused')).toBeOnTheScreen();
  });

  it('shows an unlinked-service warning when a workflow uses an unlinked OAuth2 service', async () => {
    const githubAbout: About = {
      client: { host: '10.0.2.2' },
      server: {
        schema_version: 1,
        current_time: 0,
        services: [
          {
            name: 'github',
            description: 'GitHub',
            oauth2: true,
            actions: [
              {
                name: 'new_issue',
                type: 'github.new_issue',
                description: 'New issue',
                inputs: [],
                outputs: [],
              },
            ],
            reactions: [],
          },
        ],
      },
    };
    const linked: LinkedService[] = [];

    globalThis.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/workflows')) {
        return jsonResponse(200, [workflows[0]]);
      }
      if (url.endsWith('/workflows/wf-1')) {
        const detail: Workflow = {
          ...workflows[0],
          nodes: [
            {
              id: 'trigger',
              kind: 'trigger',
              type: 'github.new_issue',
              config: {},
            },
          ],
          edges: [],
        };
        return jsonResponse(200, detail);
      }
      if (url.endsWith('/about.json')) {
        return jsonResponse(200, githubAbout);
      }
      if (url.endsWith('/services')) {
        return jsonResponse(200, linked);
      }
      return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
    }) as jest.Mock;

    await render(<App />);

    expect(
      await screen.findByTestId('workflow-unlinked-wf-1'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Uses GitHub, which is not linked yet. Link it from the web app so it can run.',
      ),
    ).toBeOnTheScreen();

    // The strip at the bottom of the card opens the Services tab.
    await fireEvent.press(
      screen.getByRole('button', { name: 'View services' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Services' }),
    ).toBeOnTheScreen();
  });

  it('searches workflows by name and clears the search', async () => {
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    const search = await screen.findByPlaceholderText(
      'Search workflows by name',
    );
    // It would replace the text that TalkBack reads (Android).
    expect(search).not.toHaveProp('accessibilityLabel');
    await fireEvent.changeText(search, 'night');
    expect(screen.getByLabelText('Nightly digest, Paused')).toBeOnTheScreen();
    expect(
      screen.queryByLabelText('Echo every count, Active'),
    ).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByLabelText('Echo every count, Active')).toBeOnTheScreen();
    expect(screen.getByLabelText('Nightly digest, Paused')).toBeOnTheScreen();
  });

  it('marks the selected filter chip as checked', async () => {
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    const all = await screen.findByRole('radio', { name: 'All (2)' });
    expect(all).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Paused (1)' }));
    expect(screen.getByRole('radio', { name: 'Paused (1)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'All (2)' })).not.toBeChecked();
  });
});

describe('Bottom tabs', () => {
  it('switches between Workflows, Services and Settings', async () => {
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Workflows' }),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('tab-services'));
    expect(
      await screen.findByRole('heading', { name: 'Services' }),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('tab-settings'));
    expect(
      await screen.findByRole('heading', { name: 'Settings' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('tab-workflows'));
    expect(
      await screen.findByLabelText('Echo every count, Active'),
    ).toBeOnTheScreen();
  });

  it('opens Settings from the connection row', async () => {
    mockApi(jsonResponse(200, workflows));

    await render(<App />);

    await fireEvent.press(
      await screen.findByRole('button', {
        name: `Connected, ${SERVER_URL}`,
      }),
    );
    expect(await screen.findByLabelText('Server address')).toBeOnTheScreen();
  });
});
