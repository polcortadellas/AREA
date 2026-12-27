import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/mocks/node';
import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';

const GITHUB_WORKFLOW_ID = '11111111-1111-4111-8111-111111111111';
const EMPTY_RUNS_WORKFLOW_ID = '33333333-3333-4333-8333-333333333333';

describe('WorkflowHistoryPage', () => {
  beforeEach(signIn);

  it('displays runs and step-by-step status, output, skipped branch, and passes a11y', async () => {
    const { container } = renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);

    expect(
      await screen.findByRole('heading', {
        name: 'Notify Discord on new GitHub issue',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Run details' }),
    ).toBeInTheDocument();

    expect(await screen.findByText('issue_trigger')).toBeInTheDocument();
    expect(screen.getByText('is_bug')).toBeInTheDocument();
    expect(screen.getByText('discord_bug_alert')).toBeInTheDocument();
    expect(screen.getByText('echo_other')).toBeInTheDocument();

    // Payloads and outputs start collapsed to a one-line summary.
    expect(
      screen.getAllByText(/Fix OAuth callback redirect/).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/1309823412990/)).toBeInTheDocument();
    expect(screen.getByText(/#bug-alerts/)).toBeInTheDocument();

    expect(screen.getByText('Skipped')).toBeInTheDocument();
    expect(screen.getByText('Skipped: branch not taken')).toBeInTheDocument();
    expect(screen.getByText('Routed to the True branch')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('switches to a failed run and displays the run error and failing step error', async () => {
    const { user } = renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);
    await screen.findByText('discord_bug_alert');

    await user.click(screen.getByRole('link', { name: /#aaaa2222/ }));

    const detailRegion = await screen.findByRole('region', {
      name: 'Run details',
    });
    expect(
      await within(detailRegion).findByText(
        'Gave up after 3 attempts: Discord answered with error 429: You are being rate limited.',
      ),
    ).toBeInTheDocument();
    expect(
      within(detailRegion).getByText(
        'Step discord_bug_alert: Gave up after 3 attempts: Discord answered with error 429: You are being rate limited.',
      ),
    ).toBeInTheDocument();
    expect(within(detailRegion).getByText('Step error')).toBeInTheDocument();
  });

  it('pauses the workflow from the history view and disables Run now', async () => {
    const { user } = renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);

    const toggle = await screen.findByRole('switch', {
      name: 'Active state for Notify Discord on new GitHub issue',
    });
    const runNow = screen.getByRole('button', { name: 'Run now' });

    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(runNow).not.toHaveAttribute('aria-disabled');

    await user.click(toggle);

    expect(
      await screen.findByText(
        '“Notify Discord on new GitHub issue” paused. Future runs are stopped.',
      ),
    ).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(runNow).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows empty state for a workflow with no runs and lets the user trigger one', async () => {
    const { user } = renderRoute(`/workflows/${EMPTY_RUNS_WORKFLOW_ID}/runs`);

    expect(await screen.findByText('No runs yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Run now' }));

    expect(
      await screen.findByRole('heading', { name: 'Run details' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('release_trigger')).toBeInTheDocument();
    expect(screen.getByText('forum_post')).toBeInTheDocument();
  });

  it('shows a translated 404 alert when the workflow does not exist', async () => {
    renderRoute('/workflows/99999999-9999-4999-8999-999999999999/runs');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This workflow or run could not be found.',
    );
  });

  it('shows a retryable error when run detail loading fails', async () => {
    let failedOnce = false;
    server.use(
      http.get('*/runs/:runId', () => {
        if (!failedOnce) {
          failedOnce = true;
          return HttpResponse.json(
            { error: 'internal_error' },
            { status: 500 },
          );
        }
        return HttpResponse.json({
          id: 'aaaa1111-1111-4111-8111-111111111111',
          workflow_id: GITHUB_WORKFLOW_ID,
          status: 'SUCCEEDED',
          trigger_payload: { ok: true },
          error: null,
          created_at: '2026-11-23T14:19:50.000Z',
          started_at: '2026-11-23T14:19:51.000Z',
          finished_at: '2026-11-23T14:19:52.000Z',
          steps: [
            {
              node_id: 'issue_trigger',
              status: 'SUCCEEDED',
              attempt: 1,
              output: { ok: true },
              error: null,
              next_retry_at: null,
              started_at: '2026-11-23T14:19:51.000Z',
              finished_at: '2026-11-23T14:19:52.000Z',
            },
          ],
        });
      }),
    );

    const { user } = renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load details for this run.',
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('issue_trigger')).toBeInTheDocument();
  });

  it('shows the attempt, error and next retry of a step waiting to be retried', async () => {
    server.use(
      http.get('*/runs/:runId', () =>
        HttpResponse.json({
          id: 'aaaa1111-1111-4111-8111-111111111111',
          workflow_id: GITHUB_WORKFLOW_ID,
          status: 'PENDING',
          trigger_payload: { ok: true },
          error: null,
          created_at: '2026-11-23T14:19:50.000Z',
          started_at: '2026-11-23T14:19:51.000Z',
          finished_at: null,
          steps: [
            {
              node_id: 'notify',
              status: 'PENDING',
              attempt: 2,
              output: null,
              error: 'discord: 503 Service Unavailable',
              next_retry_at: '2026-11-23T14:19:59.000Z',
              started_at: '2026-11-23T14:19:51.000Z',
              finished_at: null,
            },
          ],
        }),
      ),
    );

    renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);

    expect(await screen.findByText('Attempt 2')).toBeInTheDocument();
    expect(screen.getByText(/^Next retry:/)).toBeInTheDocument();
    expect(
      screen.getByText('Discord answered with error 503: Service Unavailable'),
    ).toBeInTheDocument();
  });

  it('translates the execution history view to Spanish', async () => {
    const { user } = renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);
    await screen.findByRole('heading', { name: 'Run details' });

    await user.selectOptions(screen.getByLabelText('Language'), 'es');

    expect(
      await screen.findByRole('heading', { name: 'Detalles de la ejecución' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Datos del disparador')).toBeInTheDocument();
    expect(screen.getByText('Omitido')).toBeInTheDocument();
  });

  it('copies the full run ID and expands a step output', async () => {
    const { user } = renderRoute(`/workflows/${GITHUB_WORKFLOW_ID}/runs`);
    await screen.findByText('discord_bug_alert');
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);

    await user.click(screen.getByRole('button', { name: /^Run ID:/ }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^aaaa1111-/));
    expect(await screen.findByText('Copied')).toBeInTheDocument();

    const [output] = screen.getAllByRole('button', {
      name: /^Output\s*\d+ fields?$/,
      expanded: false,
    });
    await user.click(output);
    expect(output).toHaveAttribute('aria-expanded', 'true');
  });

  it('explains a dead-lettered run and replays it from the history view', async () => {
    const { user } = renderRoute(
      `/workflows/${GITHUB_WORKFLOW_ID}/runs/aaaa3333-3333-4333-8333-333333333333`,
    );

    expect(
      await screen.findByText(/^Dead-lettered: retries exhausted/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Replay resumes from Step \d/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Replay failed steps' }),
    );
    expect(
      await screen.findByText('Replay started. Waiting for the result…'),
    ).toBeInTheDocument();
  });
});
