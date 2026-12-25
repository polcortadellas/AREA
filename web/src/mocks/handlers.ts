import { http, passthrough } from 'msw';

import { getAuthMock } from '@/shared/api/generated/auth/auth.msw';
import { getRunsMock } from '@/shared/api/generated/runs/runs.msw';
import { getServicesMock } from '@/shared/api/generated/services/services.msw';
import { getSystemMock } from '@/shared/api/generated/system/system.msw';
import { getWorkflowsMock } from '@/shared/api/generated/workflows/workflows.msw';
import { aboutHandlers } from './handlers/about';
import { authHandlers } from './handlers/auth';
import { servicesHandlers } from './handlers/services';
import { workflowHandlers } from './handlers/workflows';

/**
 * Pages and API routes share paths (/services, /runs/dead), so loading a page
 * by its URL must reach the web client and not a mock. Google sign-in is the
 * one page load that the API answers.
 */
const pageLoads = http.get('*', ({ request }) => {
  const isPage = request.headers.get('accept')?.includes('text/html');
  const isApi = new URL(request.url).pathname.startsWith('/auth/google/start');
  return isPage && !isApi ? passthrough() : undefined;
});

/**
 * Every mock handler, shared by the browser worker (dev) and the Node server (tests).
 * Hand-written handlers listed first win over the generated ones (`npm run api:gen`).
 */
export const handlers = [
  pageLoads,
  ...aboutHandlers,
  ...servicesHandlers,
  ...authHandlers,
  ...workflowHandlers,
  ...getSystemMock(),
  ...getAuthMock(),
  ...getServicesMock(),
  ...getWorkflowsMock(),
  ...getRunsMock(),
];
