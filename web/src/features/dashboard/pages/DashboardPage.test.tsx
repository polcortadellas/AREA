import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockScopes, setMockLinks } from '@/mocks/handlers/services';
import {
  getMockWorkflows,
  resetMockWorkflows,
} from '@/mocks/handlers/workflows';
import { server } from '@/mocks/node';
import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';

describe('DashboardPage', () => {
  beforeEach(signIn);

  it('lists workflows with status counts and passes accessibility checks', async () => {
    const { container } = renderRoute('/');

    expect(
      await screen.findByRole('heading', {
        name: 'Notify Discord on new GitHub issue',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Echo counter updates' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Create Discord forum thread for releases',
      }),
    ).toBeInTheDocument();

    const summary = screen.getByRole('region', { name: 'Workflow summary' });
    expect(summary).toHaveTextContent('All3');
    expect(summary).toHaveTextContent('Active2');
    expect(summary).toHaveTextContent('Paused1');

    await expectNoA11yViolations(container);
  });

  it('filters workflows by status and search query', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });

    await user.click(
      within(screen.getByRole('group', { name: 'Filter workflows' })).getByRole(
        'button',
        { name: /^Paused/ },
      ),
    );
    expect(
      screen.getByRole('heading', { name: 'Echo counter updates' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {
        name: 'Notify Discord on new GitHub issue',
      }),
    ).not.toBeInTheDocument();

    await user.click(
      within(screen.getByRole('group', { name: 'Filter workflows' })).getByRole(
        'button',
        { name: /^All/ },
      ),
    );
    await user.type(screen.getByLabelText('Search workflows'), 'forum');
    expect(
      screen.getByRole('heading', {
        name: 'Create Discord forum thread for releases',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Echo counter updates' }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Search workflows'), 'zzz');
    expect(
      screen.getByText('No workflows match your filters'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(
      screen.getByRole('heading', { name: 'Echo counter updates' }),
    ).toBeInTheDocument();
  });

  it('uses the stat cards as the status filter, and clears the search', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    const summary = screen.getByRole('region', { name: 'Workflow summary' });

    await user.click(within(summary).getByRole('button', { name: /Paused/ }));
    expect(
      within(summary).getByRole('button', { name: /Paused/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(within(summary).getByText('Filtering')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {
        name: 'Notify Discord on new GitHub issue',
      }),
    ).not.toBeInTheDocument();

    await user.click(within(summary).getByRole('button', { name: /All/ }));
    expect(
      within(summary).getByRole('button', { name: /All/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(summary).getByRole('button', { name: /Paused/ }),
    ).toHaveAttribute('aria-pressed', 'false');

    const search = screen.getByLabelText('Search workflows');
    await user.type(search, 'FORUM');
    expect(
      screen.queryByRole('heading', { name: 'Echo counter updates' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(
      screen.getByRole('heading', { name: 'Echo counter updates' }),
    ).toBeInTheDocument();
  });

  it('offers Resume instead of Run now on a paused workflow', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Echo counter updates',
    });
    const card = heading.closest('article')!;

    expect(
      within(card).queryByRole('button', { name: 'Run now' }),
    ).not.toBeInTheDocument();
    expect(within(card).getByText('Polling paused')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Resume' }));
    expect(
      await screen.findByText(
        '“Echo counter updates” resumed. Future runs are enabled.',
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('switch', {
        name: 'Active state for Echo counter updates',
      }),
    ).toBeChecked();
  });

  it('lets the user dismiss the feedback banner', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    const card = heading.closest('article')!;
    await user.click(within(card).getByRole('button', { name: 'Run now' }));

    expect(
      await screen.findByText(
        'Run queued for “Notify Discord on new GitHub issue”.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(
      screen.queryByText(
        'Run queued for “Notify Discord on new GitHub issue”.',
      ),
    ).not.toBeInTheDocument();
  });

  it('links to the failed runs when some are waiting for replay', async () => {
    renderRoute('/');
    const link = await screen.findByRole('link', { name: 'Review runs' });
    expect(link).toHaveAttribute('href', '/runs/dead');
    expect(link.closest('[role="status"]')).toHaveTextContent(
      /failed runs? (is|are) waiting/,
    );
  });

  it('pauses an active workflow via PATCH, swaps Run now for Resume, and can resume it', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    const card = heading.closest('article')!;

    const toggle = within(card).getByRole('switch', {
      name: 'Active state for Notify Discord on new GitHub issue',
    });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(
      within(card).getByRole('button', { name: 'Run now' }),
    ).not.toHaveAttribute('aria-disabled');

    await user.click(toggle);

    expect(
      await screen.findByText(
        '“Notify Discord on new GitHub issue” paused. Future runs are stopped.',
      ),
    ).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(
      within(card).queryByRole('button', { name: 'Run now' }),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: 'Resume' }),
    ).not.toHaveAttribute('aria-disabled');
    expect(within(card).getByText('Polling paused')).toBeInTheDocument();
    expect(
      getMockWorkflows().find(
        wf => wf.name === 'Notify Discord on new GitHub issue',
      )?.enabled,
    ).toBe(false);

    await user.click(toggle);

    expect(
      await screen.findByText(
        '“Notify Discord on new GitHub issue” resumed. Future runs are enabled.',
      ),
    ).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(
      within(card).getByRole('button', { name: 'Run now' }),
    ).not.toHaveAttribute('aria-disabled');
    expect(
      getMockWorkflows().find(
        wf => wf.name === 'Notify Discord on new GitHub issue',
      )?.enabled,
    ).toBe(true);
  });

  it('rolls back and shows an alert when toggling fails', async () => {
    server.use(
      http.patch('*/workflows/:workflowId', () =>
        HttpResponse.json({ error: 'internal_error' }, { status: 500 }),
      ),
    );

    const { user } = renderRoute('/');
    const toggle = await screen.findByRole('switch', {
      name: 'Active state for Notify Discord on new GitHub issue',
    });

    await user.click(toggle);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Try again.',
    );
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('confirms deletion before calling DELETE and removes the workflow', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Echo counter updates',
    });
    const card = heading.closest('article')!;

    await user.click(within(card).getByRole('button', { name: 'Delete' }));
    const confirm = within(card).getByRole('alertdialog', {
      name: 'Delete “Echo counter updates” and all its execution history? This can’t be undone.',
    });
    // Focus starts on Cancel; Esc cancels and gives focus back.
    expect(
      within(confirm).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(within(card).queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Delete' })).toHaveFocus();

    await user.click(within(card).getByRole('button', { name: 'Delete' }));
    await user.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(within(card).queryByRole('alertdialog')).not.toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Delete' }));
    await user.click(
      within(card).getByRole('button', { name: 'Delete workflow' }),
    );

    expect(
      await screen.findByText('“Echo counter updates” deleted.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Echo counter updates' }),
    ).not.toBeInTheDocument();
  });

  it('shows an alert if deleting a workflow fails', async () => {
    server.use(
      http.delete('*/workflows/:workflowId', () =>
        HttpResponse.json({ error: 'not_found' }, { status: 404 }),
      ),
    );

    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Echo counter updates',
    });
    const card = heading.closest('article')!;

    await user.click(within(card).getByRole('button', { name: 'Delete' }));
    await user.click(
      within(card).getByRole('button', { name: 'Delete workflow' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This workflow or run could not be found.',
    );
  });

  it('triggers an active workflow run and announces confirmation', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    const card = heading.closest('article')!;

    await user.click(within(card).getByRole('button', { name: 'Run now' }));

    expect(
      await screen.findByText(
        'Run queued for “Notify Discord on new GitHub issue”.',
      ),
    ).toBeInTheDocument();
  });

  it('shows an empty state when the user has no workflows', async () => {
    resetMockWorkflows([], []);
    renderRoute('/');

    expect(await screen.findByText('No workflows yet')).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Create workflow' }).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('shows an error alert with retry when loading workflows fails', async () => {
    let attempts = 0;
    server.use(
      http.get('*/workflows', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            { error: 'internal_error' },
            { status: 500 },
          );
        }
        return HttpResponse.json([]);
      }),
    );

    const { user } = renderRoute('/');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load your workflows.',
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No workflows yet')).toBeInTheDocument();
  });

  it('navigates from a workflow card to its execution history', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    const card = heading.closest('article')!;

    await user.click(
      within(card).getByRole('link', { name: 'Execution history' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Run details' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('issue_trigger')).toBeInTheDocument();
  });

  it('opens the workflow builder when clicking Edit and updates the dashboard on save', async () => {
    const { user } = renderRoute('/');
    const heading = await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    const card = heading.closest('article')!;

    await user.click(within(card).getByRole('link', { name: 'Edit' }));

    const nameInput = await screen.findByLabelText('Workflow name');
    expect(nameInput).toHaveValue('Notify Discord on new GitHub issue');

    await user.clear(nameInput);
    await user.type(nameInput, 'Renamed GitHub issue alert');
    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    expect(await screen.findByText('Saved')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Workflows' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Renamed GitHub issue alert',
      }),
    ).toBeInTheDocument();
  });

  it('shows an unlinked-service warning with a /services link in EN and ES on every workflow using an unlinked OAuth2 service', async () => {
    const { user, container, router } = renderRoute('/');

    const githubCard1 = (
      await screen.findByRole('heading', {
        name: 'Notify Discord on new GitHub issue',
      })
    ).closest('article')!;
    const dummyCard = screen
      .getByRole('heading', { name: 'Echo counter updates' })
      .closest('article')!;
    const githubCard2 = screen
      .getByRole('heading', {
        name: 'Create Discord forum thread for releases',
      })
      .closest('article')!;

    const warning1 = await within(githubCard1).findByTestId(
      'unlinked-services-warning',
    );
    const warning2 = await within(githubCard2).findByTestId(
      'unlinked-services-warning',
    );

    expect(warning1).toHaveTextContent(
      'GitHub isn’t linked. This workflow won’t run until it is.',
    );
    expect(
      within(warning1).getByRole('link', { name: 'Link services' }),
    ).toHaveAttribute('href', '/services');
    expect(warning2).toHaveTextContent(
      'GitHub isn’t linked. This workflow won’t run until it is.',
    );
    expect(
      within(warning2).getByRole('link', { name: 'Link services' }),
    ).toHaveAttribute('href', '/services');
    expect(
      within(dummyCard).queryByTestId('unlinked-services-warning'),
    ).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Language'), 'es');
    expect(warning1).toHaveTextContent(
      'GitHub no está vinculado. Este flujo no se ejecutará hasta que lo esté.',
    );
    expect(
      within(warning1).getByRole('link', { name: 'Vincular servicios' }),
    ).toHaveAttribute('href', '/services');

    await expectNoA11yViolations(container);

    await user.click(
      within(warning1).getByRole('link', { name: 'Vincular servicios' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Servicios vinculados' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/services');
  });

  it('hides the unlinked-service warning on the dashboard when the OAuth2 service is linked', async () => {
    setMockLinks([
      {
        service: 'github',
        scopes: mockScopes,
        linked_at: '2026-11-24T10:00:00Z',
      },
    ]);

    let servicesFetched = false;
    let aboutFetched = false;
    server.use(
      http.get('*/services', () => {
        servicesFetched = true;
      }),
      http.get('*/about.json', () => {
        aboutFetched = true;
      }),
    );

    renderRoute('/');
    await screen.findByRole('heading', {
      name: 'Notify Discord on new GitHub issue',
    });
    await vi.waitFor(() => {
      expect(servicesFetched).toBe(true);
      expect(aboutFetched).toBe(true);
    });

    expect(
      screen.queryByTestId('unlinked-services-warning'),
    ).not.toBeInTheDocument();
  });

  it('refetches workflows on window focus so toggles from another client appear immediately', async () => {
    renderRoute('/');

    const toggle = await screen.findByRole('switch', {
      name: 'Active state for Notify Discord on new GitHub issue',
    });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    // Simulate the workflow being paused from the Android client.
    const current = getMockWorkflows();
    resetMockWorkflows(
      current.map(wf =>
        wf.name === 'Notify Discord on new GitHub issue'
          ? { ...wf, enabled: false }
          : wf,
      ),
    );

    window.dispatchEvent(new Event('visibilitychange'));

    await vi.waitFor(() => {
      expect(toggle).toHaveAttribute('aria-checked', 'false');
    });
  });
});
