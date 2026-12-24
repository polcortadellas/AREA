import type { RunStatus, RunStep, Workflow } from './model';
import { computeGraphOrder } from './workflows';

export const ACTIVE_RUN_STATUSES = new Set<RunStatus>(['PENDING', 'RUNNING']);

export function isActiveRunStatus(status: RunStatus): boolean {
  return ACTIVE_RUN_STATUSES.has(status);
}

export function formatDateTime(
  iso: string | null | undefined,
  locale: string,
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

/** Formats elapsed time between two ISO timestamps (e.g. "450 ms", "1.45 s" or "1,45 s", "2m 05s"). */
export function formatDuration(
  startedAt: string | null | undefined,
  finishedAt: string | null | undefined,
  locale: string,
): string | null {
  if (!startedAt || !finishedAt) return null;
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(finishedAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return null;
  }
  const diffMs = endMs - startMs;
  if (diffMs < 1000) return `${diffMs} ms`;
  if (diffMs < 60_000) {
    const seconds = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(diffMs / 1000);
    return `${seconds} s`;
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

/** Shortens a UUID for scannable list badges while keeping the full ID in title/details. */
export function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

export function hasRecordEntries(
  value: Record<string, unknown> | null | undefined,
): value is Record<string, unknown> {
  return value !== null && value !== undefined && Object.keys(value).length > 0;
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/**
 * Orders run steps in execution order:
 * 1. If the workflow graph is known, traverses from trigger along edges (true branch before false).
 * 2. Otherwise sorts executed steps by `started_at` ascending, placing unstarted/skipped steps after.
 */
export function orderRunSteps(
  steps: RunStep[],
  workflow?: Pick<Workflow, 'nodes' | 'edges'> | null,
): RunStep[] {
  if (steps.length <= 1) return steps;

  if (workflow && workflow.nodes.length > 0) {
    const graphOrder = computeGraphOrder(workflow.nodes, workflow.edges);
    if (graphOrder.size > 0) {
      return [...steps].sort((a, b) => {
        const idxA = graphOrder.get(a.node_id) ?? Number.MAX_SAFE_INTEGER;
        const idxB = graphOrder.get(b.node_id) ?? Number.MAX_SAFE_INTEGER;
        if (idxA !== idxB) return idxA - idxB;
        return compareByStartTime(a, b);
      });
    }
  }

  return [...steps].sort(compareByStartTime);
}

function compareByStartTime(a: RunStep, b: RunStep): number {
  const aTime = a.started_at
    ? Date.parse(a.started_at)
    : Number.POSITIVE_INFINITY;
  const bTime = b.started_at
    ? Date.parse(b.started_at)
    : Number.POSITIVE_INFINITY;
  if (aTime !== bTime) return aTime - bTime;
  return a.node_id.localeCompare(b.node_id);
}
