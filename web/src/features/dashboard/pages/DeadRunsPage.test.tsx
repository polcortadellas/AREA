import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import type { DeadRun, RunDetail } from '@area/shared';
import { server } from '@/mocks/node';
import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';

const DEAD_RUN_ID = 'aaaa3333-3333-4333-8333-333333333333';

describe('DeadRunsPage', () => {
  beforeEach(signIn);

  it('lists dead runs with their failed step and shows the step timeline', async () => {
    const { container } = renderRoute('/runs/dead');

    const item = await screen.findByRole('link', { name: /#aaaa3333/ });
    expect(item).toHaveTextContent('Notify Discord on new GitHub issue');
    expect(item).toHaveTextContent('Failed step: discord_bug_alert');
    expect(item).toHaveTextContent('Attempts: 5');
    expect(item).toHaveTextContent(
      'Gave up after 5 attempts: Discord answered with error 503: Service Unavailable',
    );

    const detail = screen.getByRole('region', { name: 'Run details' });
    expect(
      await within(detail).findAllByText(/Login button misaligned on mobile/),
    ).not.toHaveLength(0);
    expect(within(detail).getByText('Attempt 5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replay' })).not.toHaveAttribute(
      'aria-disabled',
    );

    await expectNoA11yViolations(container);
  });

  it('shows an empty state when no run is dead', async () => {
    server.use(http.get('*/runs/dead', () => HttpResponse.json([])));
    const { container } = renderRoute('/runs/dead');

    expect(await screen.findByText('No failed runs')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Replay' }),
    ).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('shows a run that dies while the page is open, and keeps the shown one', async () => {
    const [dead] = (await (
      await fetch('http://localhost/runs/dead')
    ).json()) as DeadRun[];
    const newer = { ...dead, id: 'bbbb4444-4444-4444-8444-444444444444' };
    let listed: DeadRun[] = [];
    server.use(http.get('*/runs/dead', () => HttpResponse.json(listed)));
    renderRoute('/runs/dead');
    await screen.findByText('No failed runs');

    listed = [dead];
    const shown = await screen.findByRole(
      'link',
      { name: /#aaaa3333/ },
      { timeout: 7_000 },
    );
    expect(shown).toHaveAttribute('aria-current');

    listed = [newer, dead];
    await screen.findByRole('link', { name: /#bbbb4444/ }, { timeout: 7_000 });
    expect(screen.getByRole('link', { name: /#aaaa3333/ })).toHaveAttribute(
      'aria-current',
    );
  }, 20_000);

  it('does not show the older list that the dashboard loaded', async () => {
    const [dead] = (await (
      await fetch('http://localhost/runs/dead')
    ).json()) as DeadRun[];
    let listed: DeadRun[] = [];
    let requests = 0;
    server.use(
      http.get('*/runs/dead', () => {
        requests += 1;
        return HttpResponse.json(listed);
      }),
    );
    const { user } = renderRoute('/');
    const link = await screen.findByRole('link', { name: 'Failed runs' });
    await screen.findAllByRole('button', { name: 'Run now' });
    await waitFor(() => expect(requests).toBe(1));
    // Lets the dashboard store that answer.
    await new Promise(resolve => setTimeout(resolve, 100));

    listed = [dead];
    await user.click(link);

    // Shorter than the poll: it must come from opening the page.
    expect(
      await screen.findByRole(
        'link',
        { name: /#aaaa3333/ },
        { timeout: 2_000 },
      ),
    ).toBeInTheDocument();
  });

  it('replays a run, waits for its result and drops it from the list', async () => {
    const { user, router } = renderRoute('/runs/dead');
    const replay = await screen.findByRole('button', { name: 'Replay' });

    await user.click(replay);

    expect(router.state.location.pathname).toBe(`/runs/dead/${DEAD_RUN_ID}`);
    expect(
      await screen.findByText('Replay started. Waiting for the result…'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Dead-lettered/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(await screen.findByText('No failed runs')).toBeInTheDocument();

    // The next poll of the run reads it finished.
    expect(
      await screen.findByText(
        'Replay succeeded: the run finished.',
        {},
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Dead-lettered/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Replay/ }),
    ).not.toBeInTheDocument();
  }, 10_000);

  it('offers Replay again when the replayed run dies again', async () => {
    const dead = (await (
      await fetch(`http://localhost/runs/${DEAD_RUN_ID}`)
    ).json()) as RunDetail;
    let current = dead;
    server.use(
      http.get(`*/runs/${DEAD_RUN_ID}`, () => HttpResponse.json(current)),
      http.post('*/runs/:runId/replay', () => {
        current = { ...dead, status: 'PENDING', steps: [] };
        return HttpResponse.json({ id: DEAD_RUN_ID }, { status: 202 });
      }),
    );
    const { user } = renderRoute(`/runs/dead/${DEAD_RUN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Replay' }));
    await screen.findByText('Replay started. Waiting for the result…');
    expect(
      screen.queryByRole('button', { name: /Replay/ }),
    ).not.toBeInTheDocument();

    current = dead;
    expect(
      await screen.findByText(
        'The replay failed again. Check the step error below.',
        {},
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replay' })).not.toHaveAttribute(
      'aria-disabled',
    );
  }, 10_000);

  it('shows a translated message when the run cannot be replayed (409)', async () => {
    server.use(
      http.post('*/runs/:runId/replay', () =>
        HttpResponse.json({ error: 'run_not_replayable' }, { status: 409 }),
      ),
    );
    const { user } = renderRoute(`/runs/dead/${DEAD_RUN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Replay' }));

    expect(
      await screen.findByText(
        'This run can no longer be replayed: it is not dead or failed anymore.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replay' })).not.toHaveAttribute(
      'aria-disabled',
    );
  });

  it('shows a translated message when the server cannot be reached', async () => {
    server.use(http.post('*/runs/:runId/replay', () => HttpResponse.error()));
    const { user } = renderRoute(`/runs/dead/${DEAD_RUN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Replay' }));

    expect(
      await screen.findByText(
        'Cannot reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
  });

  it('is reachable from the navigation and translated to Spanish', async () => {
    const { user } = renderRoute('/');

    await user.click(await screen.findByRole('link', { name: 'Failed runs' }));
    await screen.findByRole('button', { name: 'Replay' });
    await user.selectOptions(screen.getByLabelText('Language'), 'es');

    expect(
      await screen.findByRole('heading', { name: 'Ejecuciones fallidas' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Volver a ejecutar' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Paso fallido:', { exact: false })).toBeVisible();
  });
});
