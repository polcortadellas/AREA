import {
  nodeDisplayName,
  serviceDisplayName,
  type AboutNode as NodeDefinition,
  type AboutService as Service,
} from '@area/shared';
import { useTranslation } from 'react-i18next';

import { Label } from '@/shared/ui/label';
import { useLanguage } from '@/shared/i18n/useLanguage';

const SELECT =
  'h-10 w-full rounded-md border border-input bg-card px-3 text-sm';

/** Service and Action (or Reaction) selects, side by side from 640px. */
export function StepSelects({
  idPrefix,
  services,
  selectedService,
  nodes,
  selectedNode,
  nodeLabel,
  onServiceChange,
  onNodeChange,
}: {
  idPrefix: string;
  services: ReadonlyArray<Service>;
  selectedService?: Service;
  nodes: ReadonlyArray<NodeDefinition>;
  selectedNode?: NodeDefinition;
  nodeLabel: string;
  onServiceChange: (service: string) => void;
  onNodeChange: (type: string) => void;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <Label htmlFor={`${idPrefix}-service`}>
            {t('builder.serviceLabel')}
          </Label>
          {selectedService?.oauth2 && (
            <span className="rounded-sm bg-warning px-1.5 py-0.5 text-[11px] font-medium text-status-foreground">
              {t('builder.oauth2Badge')}
            </span>
          )}
        </div>
        <select
          id={`${idPrefix}-service`}
          value={selectedService?.name ?? ''}
          onChange={e => onServiceChange(e.target.value)}
          className={SELECT}
        >
          {services.map(service => (
            <option key={service.name} value={service.name}>
              {serviceDisplayName(service.name, language)}
            </option>
          ))}
        </select>
        {selectedService?.description && (
          <p className="text-xs text-muted-foreground">
            {selectedService.description}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex min-h-6 items-center">
          <Label htmlFor={`${idPrefix}-node`}>{nodeLabel}</Label>
        </div>
        <select
          id={`${idPrefix}-node`}
          value={selectedNode?.type ?? ''}
          onChange={e => onNodeChange(e.target.value)}
          className={SELECT}
        >
          {nodes.map(node => (
            <option key={node.type} value={node.type}>
              {nodeDisplayName(node, language)}
            </option>
          ))}
        </select>
        {selectedNode?.description && (
          <p className="text-xs text-muted-foreground">
            {selectedNode.description}
          </p>
        )}
      </div>
    </div>
  );
}
