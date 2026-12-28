import { findNodeDefinition } from './catalogue';
import { nodeDisplayName, serviceDisplayName } from './localize';
import type { About, WorkflowNode } from './model';

/** Two letters that stand for a service without a known icon. */
export function serviceMonogram(service: string): string {
  return (
    service
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}

export type NodeTitle = {
  /** Undefined when `/about.json` does not know the node: `title` is then the raw type. */
  service?: string;
  title: string;
};

/** "GitHub · New issue" for a trigger or a reaction, in `language`. */
export function nodeTitle(
  about: About | undefined,
  node: Pick<WorkflowNode, 'kind' | 'type'>,
  language: string,
): NodeTitle {
  const match = findNodeDefinition(about, node);
  if (!match) return { title: node.type };
  return {
    service: match.service.name,
    title: `${serviceDisplayName(match.service.name, language)} · ${nodeDisplayName(match.nodeDef, language)}`,
  };
}

const preview = (value: unknown) => {
  const text = JSON.stringify(value) ?? '';
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

/** One line for a collapsed payload: `number: 128 · title: "Crash"`. */
export function summarizeRecord(value: Record<string, unknown>): string {
  return Object.entries(value)
    .map(([key, item]) => `${key}: ${preview(item)}`)
    .join(' · ');
}
