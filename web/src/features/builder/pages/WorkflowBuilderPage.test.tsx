import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockScopes, setMockLinks } from '@/mocks/handlers/services';
import {
  getMockWorkflows,
  resetMockWorkflows,
} from '@/mocks/handlers/workflows';
import { server } from '@/mocks/node';
import type { About, WorkflowInput } from '@area/shared';
import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';

/** Finds `text` inside a live region; the page can show several at once. */
async function findStatus(text: string) {
  const element = await screen.findByText(text);
  expect(element.closest('[role="status"]')).not.toBeNull();
  return element;
}

/** Opens the variable picker under `field`, filters it to `token` and inserts it with Enter. */
async function insertVariable(
  user: UserEvent,
  scope: ReturnType<typeof within>,
  field: string,
  token: string,
) {
  await user.click(
    scope.getByRole('button', { name: `Insert variable into ${field}` }),
  );
  const reference = token.replace(/^\{\{\s*|\s*\}\}$/g, '');
  await user.type(
    screen.getByRole('combobox', { name: 'Filter variables' }),
    reference,
  );
  await user.keyboard('{Enter}');
}

describe('WorkflowBuilderPage', () => {
  beforeEach(signIn);

  it('renders services, actions, reactions, inputs and output keys dynamically from /about.json with zero hardcoded services', async () => {
    const customAbout: About = {
      client: { host: '127.0.0.1' },
      server: {
        schema_version: 1,
        current_time: 1795217823,
        services: [
          {
            name: 'openweather',
            description: 'Live weather observations.',
            oauth2: false,
            actions: [
              {
                name: 'temp_exceeds',
                type: 'openweather.temp_exceeds',
                description: 'Temperature rises above a threshold.',
                inputs: [
                  {
                    key: 'city',
                    type: 'string',
                    required: true,
                    description: 'City name.',
                  },
                  {
                    key: 'threshold_c',
                    type: 'number',
                    required: true,
                    description: 'Threshold in Celsius.',
                  },
                ],
                outputs: [
                  {
                    key: 'temp_c',
                    type: 'number',
                    required: true,
                    description: 'Measured temperature.',
                  },
                ],
              },
            ],
            reactions: [],
          },
          {
            name: 'pagerduty',
            description: 'Incident response alerts.',
            oauth2: true,
            actions: [],
            reactions: [
              {
                name: 'trigger_incident',
                type: 'pagerduty.trigger_incident',
                description: 'Open an incident.',
                inputs: [
                  {
                    key: 'title',
                    type: 'string',
                    required: true,
                    description: 'Incident summary.',
                  },
                  {
                    key: 'urgent',
                    type: 'boolean',
                    required: false,
                    description: 'Page on-call immediately.',
                  },
                ],
                outputs: [
                  {
                    key: 'incident_id',
                    type: 'string',
                    required: true,
                    description: 'Created incident identifier.',
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    server.use(http.get('*/about.json', () => HttpResponse.json(customAbout)));

    const { container } = renderRoute('/workflows/new');
    await screen.findByLabelText('Workflow name');

    const triggerStep = screen.getByTestId('step-start');
    const triggerServiceSelect = within(triggerStep).getByLabelText('Service');
    expect(
      within(triggerServiceSelect)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['Openweather']);
    expect(within(triggerStep).getByLabelText('City')).toBeInTheDocument();
    expect(
      within(triggerStep).getByLabelText('Threshold c'),
    ).toBeInTheDocument();
    expect(
      within(triggerStep).getByText('{{ trigger.temp_c }}'),
    ).toBeInTheDocument();

    const reactionStep = screen.getByTestId('step-reaction_1');
    const reactionServiceSelect =
      within(reactionStep).getByLabelText('Service');
    expect(
      within(reactionServiceSelect)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['Pagerduty']);
    expect(
      within(reactionStep).getByText('OAuth2 required'),
    ).toBeInTheDocument();
    expect(within(reactionStep).getByLabelText('Title')).toBeInTheDocument();
    expect(within(reactionStep).getByLabelText('Urgent')).toHaveAttribute(
      'role',
      'switch',
    );

    await expectNoA11yViolations(container);
  });

  it('builds and submits a demo workflow with trigger, condition, 2 branches, reactions and {{ node.key }} mapping', async () => {
    let submitted: WorkflowInput | undefined;
    server.use(
      http.post('*/workflows', async ({ request }) => {
        submitted = (await request.json()) as WorkflowInput;
        const now = '2026-11-28T00:00:00Z';
        return HttpResponse.json(
          {
            id: 'wf-demo',
            name: submitted.name,
            enabled: submitted.enabled ?? true,
            created_at: now,
            updated_at: now,
            nodes: submitted.nodes,
            edges: submitted.edges,
          },
          { status: 201 },
        );
      }),
    );

    const { user, container, router } = renderRoute('/workflows/new');
    const nameInput = await screen.findByLabelText('Workflow name');
    await user.type(nameInput, 'GitHub issue router');

    const triggerStep = screen.getByTestId('step-start');
    await user.selectOptions(
      within(triggerStep).getByLabelText('Service'),
      'github',
    );
    await user.type(within(triggerStep).getByLabelText('Repo'), 'owner/area');

    await user.click(
      screen.getByRole('button', { name: 'Add condition (If / Else)' }),
    );
    // Reactions before the condition are optional: this workflow has none.
    await user.click(
      screen.getByRole('button', { name: 'Remove reaction Reaction 1' }),
    );
    const conditionStep = screen.getByTestId('step-condition');
    await insertVariable(
      user,
      within(conditionStep),
      'Value to check',
      '{{ trigger.number }}',
    );
    await user.selectOptions(
      within(conditionStep).getByLabelText('Rule'),
      'greater_than',
    );
    await user.type(within(conditionStep).getByLabelText('Compare with'), '10');

    const trueStep1 = screen.getByTestId('step-true_1');
    await user.type(within(trueStep1).getByLabelText('Message'), 'Issue');
    await insertVariable(
      user,
      within(trueStep1),
      'Message',
      '{{ trigger.title }}',
    );

    await user.click(
      screen.getByRole('button', { name: 'Add reaction to True branch' }),
    );
    const trueStep2 = screen.getByTestId('step-true_2');
    await user.selectOptions(
      within(trueStep2).getByLabelText('Service'),
      'discord',
    );
    await user.selectOptions(
      within(trueStep2).getByLabelText('Reaction'),
      'discord.send_message',
    );
    await user.type(
      within(trueStep2).getByLabelText('Webhook URL'),
      'https://discord.com/api/webhooks/123/abc',
    );
    await insertVariable(
      user,
      within(trueStep2),
      'Content',
      '{{ true_1.message }}',
    );

    const falseStep1 = screen.getByTestId('step-false_1');
    await user.selectOptions(
      within(falseStep1).getByLabelText('Service'),
      'github',
    );
    await user.type(within(falseStep1).getByLabelText('Repo'), 'owner/area');
    await user.type(within(falseStep1).getByLabelText('Issue number'), '42');
    await insertVariable(
      user,
      within(falseStep1),
      'Body',
      '{{ trigger.author }}',
    );

    await expectNoA11yViolations(container);

    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    expect(await findStatus('Saved')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/workflows/wf-demo/edit');
    expect(submitted).toEqual({
      name: 'GitHub issue router',
      enabled: true,
      nodes: [
        {
          id: 'start',
          kind: 'trigger',
          type: 'github.new_issue',
          config: { repo: 'owner/area' },
        },
        {
          id: 'condition',
          kind: 'condition',
          type: 'compare',
          config: {
            left: '{{ trigger.number }}',
            op: 'greater_than',
            right: '10',
          },
        },
        {
          id: 'true_1',
          kind: 'reaction',
          type: 'dummy.echo',
          config: { message: 'Issue {{ trigger.title }}' },
        },
        {
          id: 'true_2',
          kind: 'reaction',
          type: 'discord.send_message',
          config: {
            webhook_url: 'https://discord.com/api/webhooks/123/abc',
            content: '{{ true_1.message }}',
          },
        },
        {
          id: 'false_1',
          kind: 'reaction',
          type: 'github.create_comment',
          config: {
            repo: 'owner/area',
            issue_number: 42,
            body: '{{ trigger.author }}',
          },
        },
      ],
      edges: [
        { from: 'start', to: 'condition' },
        { from: 'condition', to: 'true_1', branch: 'true' },
        { from: 'true_1', to: 'true_2' },
        { from: 'condition', to: 'false_1', branch: 'false' },
      ],
    });
  });

  it('places a condition after a reaction and nests a second condition in a branch', async () => {
    let submitted: WorkflowInput | undefined;
    server.use(
      http.post('*/workflows', async ({ request }) => {
        submitted = (await request.json()) as WorkflowInput;
        const now = '2026-11-29T00:00:00Z';
        return HttpResponse.json(
          {
            ...submitted,
            id: 'wf-nested',
            enabled: true,
            created_at: now,
            updated_at: now,
          },
          { status: 201 },
        );
      }),
    );

    const { user, container } = renderRoute('/workflows/new');
    await user.type(await screen.findByLabelText('Workflow name'), 'Nested');
    await user.type(
      within(screen.getByTestId('step-reaction_1')).getByLabelText('Message'),
      'hi',
    );

    // The condition comes after reaction_1, so its picker offers reaction_1's output.
    await user.click(
      screen.getByRole('button', { name: 'Add condition (If / Else)' }),
    );
    const outer = screen.getByTestId('step-condition');
    await insertVariable(
      user,
      within(outer),
      'Value to check',
      '{{ reaction_1.message }}',
    );
    await user.selectOptions(
      within(outer).getByLabelText('Rule'),
      'contains_any',
    );
    await user.type(within(outer).getByLabelText('Compare with'), 'hi,hello');
    await user.type(
      within(screen.getByTestId('step-true_1')).getByLabelText('Message'),
      'yes',
    );
    await user.type(
      within(screen.getByTestId('step-false_1')).getByLabelText('Message'),
      'no',
    );

    // A second condition at the end of the True branch.
    await user.click(
      within(screen.getByTestId('branch-true')).getByRole('button', {
        name: 'Add condition to True branch',
      }),
    );
    const inner = screen.getByTestId('step-condition_1');
    expect(
      within(inner).getByRole('heading', {
        name: 'Condition (If / Else) in True branch',
      }),
    ).toBeInTheDocument();
    await user.type(within(inner).getByLabelText('Value to check'), 'a');
    await user.type(within(inner).getByLabelText('Compare with'), 'a');
    const innerTrue = screen.getByTestId('branch-true-true');
    const innerFalse = screen.getByTestId('branch-true-false');
    await user.type(within(innerTrue).getByLabelText('Message'), 'inner yes');
    await user.type(within(innerFalse).getByLabelText('Message'), 'inner no');

    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    expect(await findStatus('Saved')).toBeInTheDocument();
    expect(submitted?.edges).toEqual([
      { from: 'start', to: 'reaction_1' },
      { from: 'reaction_1', to: 'condition' },
      { from: 'condition', to: 'true_1', branch: 'true' },
      { from: 'true_1', to: 'condition_1' },
      { from: 'condition_1', to: 'true_2', branch: 'true' },
      { from: 'condition_1', to: 'false_2', branch: 'false' },
      { from: 'condition', to: 'false_1', branch: 'false' },
    ]);
  });

  it('moves a reaction to another chain with the Move to menu', async () => {
    const { user, container } = renderRoute('/workflows/new');
    await screen.findByLabelText('Workflow name');
    await user.click(
      screen.getByRole('button', { name: 'Add condition (If / Else)' }),
    );

    // The only top reaction can leave, since the condition keeps the top chain non-empty.
    await user.selectOptions(
      screen.getByLabelText('Move Reaction 1 to another chain'),
      'False branch',
    );
    const falseBranch = screen.getByTestId('branch-false');
    expect(
      within(falseBranch).getByTestId('step-reaction_1'),
    ).toBeInTheDocument();
    expect(
      within(falseBranch).getByRole('heading', {
        name: 'False branch · Reaction 2',
      }),
    ).toBeInTheDocument();

    // Back to the top chain.
    await user.selectOptions(
      screen.getByLabelText('Move False branch · Reaction 2 to another chain'),
      'Reactions',
    );
    expect(
      within(screen.getByTestId('branch-false')).queryByTestId(
        'step-reaction_1',
      ),
    ).toBeNull();
    expect(
      within(screen.getByTestId('step-reaction_1')).getByRole('heading', {
        name: 'Reaction 1',
      }),
    ).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('displays HTTP 422 validation errors inline at the offending step and marks the offending field invalid', async () => {
    const { user, container } = renderRoute('/workflows/new');
    const nameInput = await screen.findByLabelText('Workflow name');
    await user.type(nameInput, 'Broken key reference');

    const reaction1 = screen.getByTestId('step-reaction_1');
    await insertVariable(
      user,
      within(reaction1),
      'Message',
      '{{ trigger.count }}',
    );

    await user.click(screen.getByRole('button', { name: 'Add reaction' }));
    const reaction2 = screen.getByTestId('step-reaction_2');
    const reaction2Input = within(reaction2).getByLabelText('Message');
    // userEvent.type treats `{{` as an escaped literal `{`, so double it to type `{{`
    await user.type(reaction2Input, 'Bad {{{{ trigger.nope }}');

    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    const stepAlert = await within(reaction2).findByRole('alert');
    expect(stepAlert).toHaveTextContent(
      '"message": the step "trigger" has no output "nope".',
    );
    expect(reaction2Input).toHaveAttribute('aria-invalid', 'true');
    expect(
      within(screen.getByTestId('step-start')).queryByRole('alert'),
    ).not.toBeInTheDocument();
    expect(within(reaction1).queryByRole('alert')).not.toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('displays HTTP 422 empty-branch errors inline at the condition step', async () => {
    const { user } = renderRoute('/workflows/new');
    const nameInput = await screen.findByLabelText('Workflow name');
    await user.type(nameInput, 'Empty false branch');
    await user.click(
      screen.getByRole('button', { name: 'Add condition (If / Else)' }),
    );

    const conditionStep = screen.getByTestId('step-condition');
    await user.type(
      within(conditionStep).getByLabelText('Value to check'),
      '{{ trigger.count }}',
    );
    await user.type(within(conditionStep).getByLabelText('Compare with'), '5');

    const trueStep = screen.getByTestId('step-true_1');
    await user.type(within(trueStep).getByLabelText('Message'), 'ok');

    const falseBranch = screen.getByTestId('branch-false');
    await user.click(
      within(falseBranch).getByRole('button', { name: /Remove reaction/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    const conditionAlert = await within(conditionStep).findByRole('alert');
    expect(conditionAlert).toHaveTextContent(
      'The False branch is empty: add at least one step.',
    );
  });

  it('loads an existing workflow for editing and supports Spanish translations', async () => {
    resetMockWorkflows([
      {
        id: 'wf-existing',
        name: 'Existing counter echo',
        enabled: true,
        created_at: '2026-11-22T08:00:00Z',
        updated_at: '2026-11-22T08:00:00Z',
        nodes: [
          {
            id: 'start',
            kind: 'trigger',
            type: 'dummy.counter',
            config: {},
          },
          {
            id: 'reaction_1',
            kind: 'reaction',
            type: 'dummy.echo',
            config: { message: 'Count {{ trigger.count }}' },
          },
        ],
        edges: [{ from: 'start', to: 'reaction_1' }],
      },
    ]);

    const { user, container } = renderRoute('/workflows/wf-existing/edit');
    const nameInput = await screen.findByLabelText('Workflow name');
    expect(
      screen.getByRole('heading', { name: 'Edit workflow' }),
    ).toBeInTheDocument();
    expect(nameInput).toHaveValue('Existing counter echo');

    await user.selectOptions(screen.getByLabelText('Language'), 'es');
    expect(
      await screen.findByRole('heading', { name: 'Editar flujo de trabajo' }),
    ).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('redirects to the edit route after creating a workflow so a second save updates it via PUT', async () => {
    resetMockWorkflows([], []);

    const calls: Array<{ method: string; path: string; body: WorkflowInput }> =
      [];
    server.use(
      http.post('*/workflows', async ({ request }) => {
        calls.push({
          method: request.method,
          path: new URL(request.url).pathname,
          body: (await request.clone().json()) as WorkflowInput,
        });
      }),
      http.put('*/workflows/:workflowId', async ({ request }) => {
        calls.push({
          method: request.method,
          path: new URL(request.url).pathname,
          body: (await request.clone().json()) as WorkflowInput,
        });
      }),
    );

    const { user, router } = renderRoute('/workflows/new');
    const nameInput = await screen.findByLabelText('Workflow name');
    await user.type(nameInput, 'First draft');

    const reaction1 = screen.getByTestId('step-reaction_1');
    await user.type(
      within(reaction1).getByLabelText('Message'),
      'Count {{{{ trigger.count }}',
    );

    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    expect(
      await screen.findByRole('heading', { name: 'Edit workflow' }),
    ).toBeInTheDocument();
    expect(await findStatus('Saved')).toBeInTheDocument();

    const createdId = getMockWorkflows()[0]?.id;
    expect(createdId).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/workflows/${createdId}/edit`);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: '/workflows',
      body: { name: 'First draft' },
    });

    const editNameInput = screen.getByLabelText('Workflow name');
    expect(editNameInput).toHaveValue('First draft');
    await user.clear(editNameInput);
    await user.type(editNameInput, 'Updated draft');
    // Editing replaces "Saved" with "Unsaved changes" in the header.
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save workflow' }));

    expect(await findStatus('Saved')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/workflows/${createdId}/edit`);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      method: 'PUT',
      path: `/workflows/${createdId}`,
      body: { name: 'Updated draft' },
    });
    expect(getMockWorkflows()).toHaveLength(1);
    expect(getMockWorkflows()[0]).toMatchObject({
      id: createdId,
      name: 'Updated draft',
    });
  });

  it('warns with a link to /services in EN and ES when the workflow uses an unlinked OAuth2 service', async () => {
    const { user, container } = renderRoute('/workflows/new');
    await screen.findByLabelText('Workflow name');

    // Default draft uses dummy (oauth2: false), so no warning is shown.
    expect(
      screen.queryByTestId('unlinked-services-warning'),
    ).not.toBeInTheDocument();

    const triggerStep = screen.getByTestId('step-start');
    await user.selectOptions(
      within(triggerStep).getByLabelText('Service'),
      'github',
    );

    const warning = await screen.findByTestId('unlinked-services-warning');
    expect(warning).toHaveTextContent(
      'This workflow uses GitHub, which isn’t linked to your account yet.',
    );
    expect(
      within(warning).getByRole('link', { name: 'Link services' }),
    ).toHaveAttribute('href', '/services');

    await user.selectOptions(screen.getByLabelText('Language'), 'es');
    expect(warning).toHaveTextContent(
      'Este flujo usa GitHub, que aún no está vinculado a tu cuenta.',
    );
    expect(
      within(warning).getByRole('link', { name: 'Vincular servicios' }),
    ).toHaveAttribute('href', '/services');

    await expectNoA11yViolations(container);

    // Switching back to a non-OAuth2 service clears the warning.
    await user.selectOptions(
      within(triggerStep).getByLabelText('Servicio'),
      'dummy',
    );
    expect(
      screen.queryByTestId('unlinked-services-warning'),
    ).not.toBeInTheDocument();

    // Selecting an unlinked OAuth2 service inside a condition branch shows it again.
    await user.click(
      screen.getByRole('button', { name: 'Añadir condición (Si / Si no)' }),
    );
    const falseStep = screen.getByTestId('step-false_1');
    await user.selectOptions(
      within(falseStep).getByLabelText('Servicio'),
      'github',
    );
    expect(
      await screen.findByTestId('unlinked-services-warning'),
    ).toHaveTextContent('Este flujo usa GitHub');
  });

  it('hides the unlinked-service warning in the builder when the OAuth2 service is linked', async () => {
    setMockLinks([
      {
        service: 'github',
        scopes: mockScopes,
        linked_at: '2026-11-24T10:00:00Z',
      },
    ]);

    let servicesFetched = false;
    server.use(
      http.get('*/services', () => {
        servicesFetched = true;
      }),
    );

    renderRoute('/workflows/11111111-1111-4111-8111-111111111111/edit');
    expect(await screen.findByLabelText('Workflow name')).toHaveValue(
      'Notify Discord on new GitHub issue',
    );
    await vi.waitFor(() => {
      expect(servicesFetched).toBe(true);
    });
    expect(
      screen.queryByTestId('unlinked-services-warning'),
    ).not.toBeInTheDocument();
  });

  it('lists only the outputs of earlier steps in the variable picker, and Esc gives focus back', async () => {
    const { user } = renderRoute('/workflows/new');
    await screen.findByLabelText('Workflow name');
    await user.click(screen.getByRole('button', { name: 'Add reaction' }));

    const reaction2 = screen.getByTestId('step-reaction_2');
    const insert = within(reaction2).getByRole('button', {
      name: 'Insert variable into Message',
    });
    await user.click(insert);
    const list = screen.getByRole('listbox', { name: 'Upstream outputs' });
    expect(
      within(list)
        .getAllByRole('group')
        .map(group => group.getAttribute('aria-label')),
    ).toEqual(['1 · Trigger · Dummy Counter', 'Reaction 1 · Dummy Echo']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(insert).toHaveFocus();

    // Reaction 1 runs first: it sees only the trigger.
    const reaction1 = screen.getByTestId('step-reaction_1');
    await user.click(
      within(reaction1).getByRole('button', {
        name: 'Insert variable into Message',
      }),
    );
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('group')
        .map(group => group.getAttribute('aria-label')),
    ).toEqual(['1 · Trigger · Dummy Counter']);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(within(reaction1).getByLabelText('Message')).toHaveValue(
      '{{ trigger.count }}',
    );
  });

  it('adds, moves and removes reactions with the keyboard only', async () => {
    const { user } = renderRoute('/workflows/new');
    await screen.findByLabelText('Workflow name');

    screen.getByRole('button', { name: 'Add reaction' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('step-reaction_2')).toBeInTheDocument();

    screen.getByRole('button', { name: 'Move up Reaction 2' }).focus();
    await user.keyboard('{Enter}');
    const steps = screen
      .getAllByTestId(/^step-reaction_/)
      .map(step => step.getAttribute('data-node-id'));
    expect(steps).toEqual(['reaction_2', 'reaction_1']);

    screen.getByRole('button', { name: 'Remove reaction Reaction 2' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByTestId('step-reaction_1')).not.toBeInTheDocument();
    // The last top-level reaction cannot be removed.
    expect(
      screen.getByRole('button', { name: 'Remove reaction Reaction 1' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('opens and closes a step from its bar', async () => {
    const { user } = renderRoute('/workflows/new');
    await screen.findByLabelText('Workflow name');

    const toggle = within(screen.getByTestId('step-start')).getByRole(
      'button',
      { name: '1 · Trigger', expanded: true },
    );
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByLabelText('Service', { selector: '#trigger-service' }),
    ).not.toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });
});
