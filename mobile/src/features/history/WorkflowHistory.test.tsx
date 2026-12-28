import type {
  About,
  LinkedService,
  Run,
  RunDetail,
  Workflow,
  WorkflowSummary,
} from '@area/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';

import App from '../../App';
import { i18n } from '../../i18n';
import { clearToken, writeToken } from '../../storage/tokenStorage';
import { jsonResponse } from '../../testUtils';

const SERVER_URL = 'http://10.0.2.2:8080';
const WORKFLOW_ID = '11111111-1111-4111-8111-111111111111';
const RUN_OK_ID = 'aaaa1111-1111-4111-8111-111111111111';
const RUN_FAIL_ID = 'aaaa2222-2222-4222-8222-222222222222';

const sampleAbout: About = {
  client: { host: '10.0.2.2' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'github',
        description: 'GitHub events.',
        oauth2: true,
        actions: [
          {
            name: 'new_issue',
            type: 'github.new_issue',
            description: 'Triggers when a new GitHub issue is opened.',
            inputs: [],
            outputs: [],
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
            description: 'Posts a message to Discord.',
            inputs: [],
            outputs: [],
          },
        ],
      },
    ],
  },
};

const sampleLinked: LinkedService[] = [
  {
    service: 'github',
    scopes: 'repo',
    linked_at: '2026-11-29T10:00:00Z',
  },
];

const sampleWorkflowSummary: WorkflowSummary = {
  id: WORKFLOW_ID,
  name: 'Notify Discord on GitHub issue',
  enabled: true,
  created_at: '2026-11-29T10:00:00Z',
  updated_at: '2026-11-29T10:00:00Z',
};

const sampleWorkflow: Workflow = {
  ...sampleWorkflowSummary,
  nodes: [
    {
      id: 'issue_trigger',
      kind: 'trigger',
      type: 'github.new_issue',
      config: { repo: 'area/app' },
    },
    {
      id: 'is_bug',
      kind: 'condition',
      type: 'condition',
      config: { left: '{{ trigger.labels }}', op: 'contains', right: 'bug' },
    },
    {
      id: 'discord_alert',
      kind: 'reaction',
      type: 'discord.send_message',
      config: { content: 'Bug: {{ trigger.title }}' },
    },
    {
      id: 'other_step',
      kind: 'reaction',
      type: 'discord.send_message',
      config: { content: 'Other: {{ trigger.title }}' },
    },
  ],
  edges: [
    { from: 'issue_trigger', to: 'is_bug' },
    { from: 'is_bug', to: 'discord_alert', branch: 'true' },
    { from: 'is_bug', to: 'other_step', branch: 'false' },
  ],
};

const succeededRun: Run = {
  id: RUN_OK_ID,
  workflow_id: WORKFLOW_ID,
  status: 'SUCCEEDED',
  trigger_payload: { title: 'Fix OAuth redirect', labels: 'bug' },
  error: null,
  created_at: '2026-11-30T10:00:00Z',
  started_at: '2026-11-30T10:00:01Z',
  finished_at: '2026-11-30T10:00:02.450Z',
};

const failedRun: Run = {
  id: RUN_FAIL_ID,
  workflow_id: WORKFLOW_ID,
  status: 'FAILED',
  trigger_payload: { title: 'Rate limit test', labels: 'bug' },
  error: 'node discord_alert: discord: 429 You are being rate limited.',
  created_at: '2026-11-30T09:00:00Z',
  started_at: '2026-11-30T09:00:01Z',
  finished_at: '2026-11-30T09:00:01.400Z',
};

const succeededRunDetail: RunDetail = {
  ...succeededRun,
  steps: [
    {
      node_id: 'other_step',
      status: 'SKIPPED',
      attempt: 0,
      output: null,
      error: null,
      next_retry_at: null,
      started_at: null,
      finished_at: null,
    },
    {
      node_id: 'discord_alert',
      status: 'SUCCEEDED',
      attempt: 1,
      output: { message_id: 'msg-12345' },
      error: null,
      next_retry_at: null,
      started_at: '2026-11-30T10:00:01.500Z',
      finished_at: '2026-11-30T10:00:02.450Z',
    },
    {
      node_id: 'issue_trigger',
      status: 'SUCCEEDED',
      attempt: 1,
      output: { title: 'Fix OAuth redirect' },
      error: null,
      next_retry_at: null,
      started_at: '2026-11-30T10:00:01.000Z',
      finished_at: '2026-11-30T10:00:01.200Z',
    },
    {
      node_id: 'is_bug',
      status: 'SUCCEEDED',
      attempt: 1,
      output: { result: true },
      error: null,
      next_retry_at: null,
      started_at: '2026-11-30T10:00:01.200Z',
      finished_at: '2026-11-30T10:00:01.500Z',
    },
  ],
};

const failedRunDetail: RunDetail = {
  ...failedRun,
  steps: [
    {
      node_id: 'issue_trigger',
      status: 'SUCCEEDED',
      attempt: 1,
      output: { title: 'Rate limit test' },
      error: null,
      next_retry_at: null,
      started_at: '2026-11-30T09:00:01.000Z',
      finished_at: '2026-11-30T09:00:01.100Z',
    },
    {
      node_id: 'discord_alert',
      status: 'FAILED',
      attempt: 1,
      output: null,
      error: 'discord: 429 You are being rate limited.',
      next_retry_at: null,
      started_at: '2026-11-30T09:00:01.100Z',
      finished_at: '2026-11-30T09:00:01.400Z',
    },
  ],
};

function mockHistoryApi(options?: {
  workflow?: Workflow;
  runsResponses?: Response[];
  runDetails?: Record<string, RunDetail>;
}) {
  let currentWorkflow = options?.workflow ?? { ...sampleWorkflow };
  let runsCalls = 0;
  const runsList = options?.runsResponses ?? [
    jsonResponse(200, [succeededRun, failedRun]),
  ];
  const details = options?.runDetails ?? {
    [RUN_OK_ID]: succeededRunDetail,
    [RUN_FAIL_ID]: failedRunDetail,
  };

  globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (
      url.endsWith(`/workflows/${WORKFLOW_ID}/trigger`) &&
      init?.method === 'POST'
    ) {
      return jsonResponse(202, { id: RUN_OK_ID });
    }
    if (url.endsWith(`/workflows/${WORKFLOW_ID}`) && init?.method === 'PATCH') {
      const patch = JSON.parse(String(init.body)) as { enabled: boolean };
      currentWorkflow = { ...currentWorkflow, enabled: patch.enabled };
      return jsonResponse(200, currentWorkflow);
    }
    if (url.includes(`/workflows/${WORKFLOW_ID}/runs`)) {
      return runsList[Math.min(runsCalls++, runsList.length - 1)];
    }
    if (url.endsWith(`/workflows/${WORKFLOW_ID}`)) {
      return jsonResponse(200, currentWorkflow);
    }
    if (url.includes('/runs/')) {
      const id = url.split('/runs/')[1];
      const detail = details[id];
      return detail
        ? jsonResponse(200, detail)
        : jsonResponse(404, { error: 'not_found' });
    }
    if (url.endsWith('/workflows')) {
      return jsonResponse(200, [
        { ...sampleWorkflowSummary, enabled: currentWorkflow.enabled },
      ]);
    }
    if (url.endsWith('/about.json')) {
      return jsonResponse(200, sampleAbout);
    }
    if (url.endsWith('/services')) {
      return jsonResponse(200, sampleLinked);
    }
    return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
  }) as jest.Mock;
}

async function openWorkflowDetail() {
  await render(<App />);
  await fireEvent.press(
    await screen.findByTestId(`workflow-open-${WORKFLOW_ID}`),
  );
}

afterEach(() => {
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

describe('WorkflowDetailScreen and RunDetailScreen', () => {
  it('displays read-only workflow steps from /about.json and navigates into per-step run details', async () => {
    mockHistoryApi();

    await openWorkflowDetail();

    // Recent runs is the default tab; the steps sit behind the second one.
    expect(
      await screen.findByRole('tab', { name: 'Recent runs' }),
    ).toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: 'Workflow steps' }));

    expect(
      await screen.findByTestId('workflow-step-issue_trigger'),
    ).toBeOnTheScreen();
    expect(screen.getByText('GitHub · New issue')).toBeOnTheScreen();
    expect(screen.getAllByText('Discord · Send message').length).toBe(2);
    expect(screen.getByText('True branch')).toBeOnTheScreen();
    expect(screen.getByText('False branch')).toBeOnTheScreen();
    expect(screen.getByText('Edit steps from the web app.')).toBeOnTheScreen();

    // Configuration starts collapsed.
    expect(screen.queryByText('area/app')).not.toBeOnTheScreen();
    await fireEvent.press(
      screen.getByTestId('workflow-step-config-issue_trigger-toggle'),
    );
    expect(screen.getByText('area/app')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('tab', { name: 'Recent runs' }));

    // Tap the succeeded run to inspect its ordered per-step timeline.
    await fireEvent.press(await screen.findByTestId(`run-row-${RUN_OK_ID}`));

    expect(await screen.findByTestId('run-detail-steps')).toBeOnTheScreen();
    expect(screen.getByTestId('run-step-issue_trigger')).toBeOnTheScreen();
    expect(screen.getByTestId('run-step-is_bug')).toBeOnTheScreen();
    expect(screen.getByTestId('run-step-discord_alert')).toBeOnTheScreen();
    expect(screen.getByTestId('run-step-other_step')).toBeOnTheScreen();

    expect(
      within(screen.getByTestId('run-step-discord_alert')).getByText(
        /msg-12345/,
      ),
    ).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('run-step-other_step')).getByText(
        'Skipped: branch not taken',
      ),
    ).toBeOnTheScreen();

    // Summary: selectable full run ID, timing grid and collapsed payload.
    expect(screen.getByTestId('run-detail-id')).toHaveTextContent(RUN_OK_ID);
    expect(screen.getByTestId('run-detail-id').props.selectable).toBe(true);
    for (const label of ['Queued', 'Started', 'Finished', 'Duration']) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }
    const payload = screen.getByRole('button', {
      name: 'Trigger payload, 2 fields',
    });
    expect(payload).not.toBeExpanded();
    await fireEvent.press(payload);
    expect(payload).toBeExpanded();
    expect(screen.getByText(/"title": "Fix OAuth redirect"/)).toBeOnTheScreen();

    // The condition says which branch it took.
    expect(
      within(screen.getByTestId('run-step-is_bug')).getByText(
        'Routed to the True branch',
      ),
    ).toBeOnTheScreen();
  });

  it('shows failed run and step errors on RunDetailScreen', async () => {
    mockHistoryApi();

    await openWorkflowDetail();
    await fireEvent.press(await screen.findByTestId(`run-row-${RUN_FAIL_ID}`));

    expect(await screen.findByTestId('run-detail-run-error')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Run error: Step discord_alert: Discord answered with error 429: You are being rate limited.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('run-step-error-discord_alert'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Step error: Discord answered with error 429: You are being rate limited.',
      ),
    ).toBeOnTheScreen();
  });

  it('pauses the workflow on WorkflowDetail, disables Run now, and triggers a run when active', async () => {
    mockHistoryApi();

    await openWorkflowDetail();

    const runNow = await screen.findByTestId('workflow-detail-run-now');
    expect(runNow.props.accessibilityState.disabled).toBe(false);

    // Trigger a manual run while active.
    await fireEvent.press(runNow);
    expect(
      await screen.findByText(
        'Run queued for “Notify Discord on GitHub issue”.',
      ),
    ).toBeOnTheScreen();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/workflows/${WORKFLOW_ID}/trigger`,
      expect.objectContaining({ method: 'POST' }),
    );

    // Pause the workflow and confirm Run now becomes disabled.
    const toggle = screen.getByTestId('workflow-detail-toggle');
    expect(toggle).toBeChecked();
    await fireEvent.press(toggle);
    expect(
      await screen.findByText('“Notify Discord on GitHub issue” paused.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('workflow-detail-run-now').props.accessibilityState
        .disabled,
    ).toBe(true);
  });

  it('refreshes execution history on pull-to-refresh', async () => {
    mockHistoryApi({
      runsResponses: [jsonResponse(200, []), jsonResponse(200, [succeededRun])],
    });

    await openWorkflowDetail();

    expect(await screen.findByTestId('runs-empty')).toBeOnTheScreen();

    const scroll = screen.getByTestId('workflow-detail-screen');
    await act(async () => {
      await scroll.props.refreshControl.props.onRefresh();
    });

    expect(await screen.findByTestId(`run-row-${RUN_OK_ID}`)).toBeOnTheScreen();
  });

  it('shows a retryable error when loading runs fails and renders in Spanish', async () => {
    await i18n.changeLanguage('es');
    mockHistoryApi({
      runsResponses: [
        jsonResponse(500, { error: 'internal_error' }),
        jsonResponse(200, [succeededRun]),
      ],
    });

    await openWorkflowDetail();

    expect(await screen.findByTestId('runs-error')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByTestId(`run-row-${RUN_OK_ID}`)).toBeOnTheScreen();
    expect(screen.getByText('Completada')).toBeOnTheScreen();
  });
});
