import esCatalogue from './i18n/locales/es/catalogue.json';
import { humanizeKey } from './humanize';
import type { About, AboutNode, Field } from './model';

type NodeText = {
  name: string;
  description: string;
  inputs: Record<string, string>;
  outputs: Record<string, string>;
};

type Catalogue = {
  services: Record<string, { name: string; description: string }>;
  nodes: Record<string, NodeText>;
  /** Form labels, by input key. */
  fields: Record<string, string>;
};

/**
 * Translations of the texts in `/about.json`, which the server writes in
 * English. A node missing here still works: it shows the server's own text.
 */
const CATALOGUES: Partial<Record<string, Catalogue>> = { es: esCatalogue };

const SERVICE_NAMES: Record<string, string> = { github: 'GitHub' };

export function serviceDisplayName(service: string, language: string): string {
  return (
    CATALOGUES[language]?.services[service]?.name ??
    SERVICE_NAMES[service] ??
    humanizeKey(service)
  );
}

/** "New issue" or "Nueva incidencia" for `github.new_issue`. */
export function nodeDisplayName(
  node: Pick<AboutNode, 'name' | 'type'>,
  language: string,
): string {
  return CATALOGUES[language]?.nodes[node.type]?.name ?? humanizeKey(node.name);
}

/** Label of a form field, from its key. */
export function fieldLabel(key: string, language: string): string {
  return CATALOGUES[language]?.fields[key] ?? humanizeKey(key);
}

/** `/about.json` with its descriptions in `language`. Names and keys are identifiers: unchanged. */
export function localizeAbout(about: About, language: string): About {
  const catalogue = CATALOGUES[language];
  if (!catalogue) return about;

  const fields = (list: Field[], texts: Record<string, string> | undefined) =>
    (list ?? []).map(field => ({
      ...field,
      description: texts?.[field.key] ?? field.description,
    }));
  const nodes = (list: AboutNode[]) =>
    (list ?? []).map(node => {
      const text = catalogue.nodes[node.type];
      return {
        ...node,
        description: text?.description ?? node.description,
        inputs: fields(node.inputs, text?.inputs),
        outputs: fields(node.outputs, text?.outputs),
      };
    });

  return {
    ...about,
    server: {
      ...about.server,
      services: (about.server?.services ?? []).map(service => ({
        ...service,
        description:
          catalogue.services[service.name]?.description ?? service.description,
        actions: nodes(service.actions),
        reactions: nodes(service.reactions),
      })),
    },
  };
}
