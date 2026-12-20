import type { DraftConfig } from './workflowGraph';

/** "repo: owner/area · labels: bug" from the filled-in fields, for a closed step. */
export function configPreview(config: DraftConfig): string | undefined {
  const parts = Object.entries(config)
    .filter(([, value]) => value !== '' && value !== false)
    .map(([key, value]) => `${key}: ${value === true ? 'true' : value}`);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}
