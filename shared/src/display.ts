import { findNodeDefinition } from './catalogue';
import type { About, WorkflowNode } from './model';

const SERVICE_NAMES: Record<string, string> = { github: 'GitHub' };
const ACRONYMS = new Set(['api', 'ci', 'id', 'pr', 'url']);

/** Turns a key from `/about.json` into a label (`new_issue` -> "New issue", `webhook_url` -> "Webhook URL"). */
export function humanizeKey(key: string): string {
  const words = key.split(/[_\s]+/).filter(Boolean);
  const label = words
    .map(word => (ACRONYMS.has(word) ? word.toUpperCase() : word))
    .join(' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function serviceDisplayName(service: string): string {
  return SERVICE_NAMES[service] ?? humanizeKey(service);
}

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

/** "GitHub · New issue" for a trigger or a reaction. */
export function nodeTitle(
  about: About | undefined,
  node: Pick<WorkflowNode, 'kind' | 'type'>,
): NodeTitle {
  const match = findNodeDefinition(about, node);
  if (!match) return { title: node.type };
  return {
    service: match.service.name,
    title: `${serviceDisplayName(match.service.name)} · ${humanizeKey(match.nodeDef.name)}`,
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
