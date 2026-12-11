import type { RouteObject } from 'react-router';

import { DashboardPage } from './pages/DashboardPage';
import { DeadRunsPage } from './pages/DeadRunsPage';
import { WorkflowHistoryPage } from './pages/WorkflowHistoryPage';

export const dashboardRoutes: RouteObject[] = [
  {
    index: true,
    Component: DashboardPage,
  },
  {
    path: 'workflows/:workflowId/runs',
    Component: WorkflowHistoryPage,
  },
  {
    path: 'workflows/:workflowId/runs/:runId',
    Component: WorkflowHistoryPage,
  },
  {
    // One route, so pinning a run in the URL keeps the page and its replay state.
    path: 'runs/dead/:runId?',
    Component: DeadRunsPage,
  },
];
