import { leftoverEnglish } from '@area/shared/testing/leftoverEnglish';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@/mocks/node';
import { mockAbout } from '@/mocks/handlers/about';
import { setMockLinks } from '@/mocks/handlers/services';
import { resources } from '@/shared/i18n/resources';
import { renderRoute, signIn } from './render';

// From mocks/handlers/workflows.ts
const GITHUB_WORKFLOW_ID = '11111111-1111-4111-8111-111111111111';
const DEAD_RUN_ID = 'aaaa3333-3333-4333-8333-333333333333';

const catalogueTexts = mockAbout.server.services.flatMap(service => [
  service.description,
  ...[...service.actions, ...service.reactions].flatMap(node => [
    node.description,
    ...[...node.inputs, ...node.outputs].map(field => field.description),
  ]),
]);

const findEnglish = leftoverEnglish(
  resources.en.common,
  resources.es.common,
  catalogueTexts,
);

const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];

/** Every text a user can see or hear, except names of languages (marked with `lang`). */
function textsOnScreen(): string[] {
  const texts: string[] = [];
  for (const element of document.body.querySelectorAll('*')) {
    if (element.closest('[lang]:not(html)')) continue;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) texts.push(node.textContent ?? '');
    }
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value) texts.push(value);
    }
  }
  return texts;
}

const PUBLIC = [
  ['/login', 'Iniciar sesión'],
  ['/login?error=access_denied', 'Iniciar sesión'],
  ['/register', 'Crea tu cuenta'],
  ['/verify-email', 'Confirma tu correo'],
  ['/verify-email?token=abc', 'Confirma tu correo'],
] as const;

const PRIVATE = [
  ['/', 'Tus flujos de trabajo'],
  ['/workflows/new', 'Crear flujo de trabajo'],
  [`/workflows/${GITHUB_WORKFLOW_ID}/edit`, 'Editar flujo de trabajo'],
  [`/workflows/${GITHUB_WORKFLOW_ID}/runs`, 'Detalles de la ejecución'],
  [`/runs/dead/${DEAD_RUN_ID}`, 'Detalles de la ejecución'],
  ['/services', 'Servicios vinculados'],
  ['/services?error=invalid_state', 'Servicios vinculados'],
  ['/nowhere', 'Página no encontrada'],
] as const;

async function switchAndCheck(path: string, heading: string) {
  const { user } = renderRoute(path);
  // Shown in English first, so text kept from before the switch is caught too.
  await user.selectOptions(await screen.findByLabelText('Language'), 'es');
  await screen.findAllByRole('heading', { name: heading });
  await waitFor(() =>
    expect(screen.queryByText(/^Cargando/)).not.toBeInTheDocument(),
  );
  expect(findEnglish(textsOnScreen())).toEqual([]);
}

describe('switching to Spanish', () => {
  it.each(PUBLIC)('leaves no English on %s', switchAndCheck);

  describe('signed in', () => {
    beforeEach(() => {
      signIn();
      setMockLinks([]);
    });
    it.each(PRIVATE)('leaves no English on %s', switchAndCheck);
  });

  // Each error is on screen before the switch: it must change with it.
  describe('translates an error already shown', () => {
    it('for a bad login', async () => {
      server.use(
        http.post('*/auth/login', () =>
          HttpResponse.json({ error: 'invalid_credentials' }, { status: 401 }),
        ),
      );
      const { user } = renderRoute('/login');
      await user.type(await screen.findByLabelText('Email'), 'a@example.com');
      await user.type(screen.getByLabelText('Password'), 'wrong-password');
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await screen.findByText('Wrong email or password.');

      await user.selectOptions(screen.getByLabelText('Language'), 'es');

      expect(
        await screen.findByText('Correo o contraseña incorrectos.'),
      ).toBeInTheDocument();
      expect(findEnglish(textsOnScreen())).toEqual([]);
    });

    it('for an invalid workflow', async () => {
      signIn();
      const { user } = renderRoute('/workflows/new');
      await user.type(await screen.findByLabelText('Workflow name'), 'Mío');
      await user.click(screen.getByRole('button', { name: 'Save workflow' }));
      await screen.findAllByText(/"message" is required/);

      await user.selectOptions(screen.getByLabelText('Language'), 'es');

      expect(
        await screen.findAllByText(/«message» es obligatorio/),
      ).not.toHaveLength(0);
      expect(findEnglish(textsOnScreen())).toEqual([]);
    });

    it('for a failed replay', async () => {
      signIn();
      server.use(
        http.post('*/runs/:runId/replay', () =>
          HttpResponse.json({ error: 'run_not_replayable' }, { status: 409 }),
        ),
      );
      const { user } = renderRoute(`/runs/dead/${DEAD_RUN_ID}`);
      await user.click(await screen.findByRole('button', { name: 'Replay' }));
      await screen.findByText(/can no longer be replayed/);

      await user.selectOptions(screen.getByLabelText('Language'), 'es');

      expect(
        await screen.findByText(/ya no se puede volver a ejecutar/),
      ).toBeInTheDocument();
      expect(findEnglish(textsOnScreen())).toEqual([]);
    });
  });

  it('finds English left on a screen', () => {
    expect(
      findEnglish([
        'Your workflows',
        'Pause',
        'Delete “Mine”?',
        'Returns the message it receives.',
        'Tus flujos de trabajo',
        'My own workflow name',
      ]),
    ).toEqual([
      'Your workflows',
      'Pause',
      'Delete “Mine”?',
      'Returns the message it receives.',
    ]);
  });
});
