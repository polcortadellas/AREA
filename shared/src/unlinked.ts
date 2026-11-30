import type { About, LinkedService, WorkflowNode } from './model';

/**
 * Returns the names of services that require OAuth2 in `/about.json` and are
 * not present in the user's `GET /services` response.
 *
 * Returns an empty set while either response is unavailable so callers do not
 * flash false warnings while data is still loading or when a request fails.
 */
export function unlinkedOAuth2Services(
  about: About | undefined,
  linkedServices: ReadonlyArray<LinkedService> | undefined,
): Set<string> {
  if (!about || !linkedServices) {
    return new Set();
  }
  const linked = new Set(linkedServices.map(item => item.service));
  return new Set(
    (about.server?.services ?? [])
      .filter(service => service.oauth2 && !linked.has(service.name))
      .map(service => service.name),
  );
}

/** Resolves the service name from `/about.json` that owns a workflow node. */
export function findServiceNameForNode(
  about: About,
  node: Pick<WorkflowNode, 'kind' | 'type'>,
): string | undefined {
  if (node.kind === 'condition' || !node.type) {
    return undefined;
  }
  for (const service of about.server?.services ?? []) {
    const definitions =
      (node.kind === 'trigger' ? service.actions : service.reactions) ?? [];
    if (definitions.some(def => def.type === node.type)) {
      return service.name;
    }
  }
  return undefined;
}

/**
 * Returns the unique OAuth2-required services used by `nodes` that are not in
 * `linkedServices`, in first-seen order.
 */
export function findUnlinkedWorkflowServices(
  about: About | undefined,
  linkedServices: ReadonlyArray<LinkedService> | undefined,
  nodes: ReadonlyArray<Pick<WorkflowNode, 'kind' | 'type'>>,
): string[] {
  if (!about || !linkedServices) {
    return [];
  }
  const unlinked = unlinkedOAuth2Services(about, linkedServices);
  if (unlinked.size === 0) {
    return [];
  }

  const found: string[] = [];
  const seen = new Set<string>();
  for (const node of nodes) {
    const serviceName = findServiceNameForNode(about, node);
    if (serviceName && unlinked.has(serviceName) && !seen.has(serviceName)) {
      seen.add(serviceName);
      found.push(serviceName);
    }
  }
  return found;
}

/** Joins service names for human-readable sentences (e.g. `"github, google and spotify"`). */
export function formatServiceList(
  services: ReadonlyArray<string>,
  conjunction: string,
): string {
  if (services.length <= 1) {
    return services[0] ?? '';
  }
  return `${services.slice(0, -1).join(', ')} ${conjunction} ${services[services.length - 1]}`;
}
