import {
  findNodeDefinition,
  nodeDisplayName,
  serviceDisplayName,
  type About,
  type UpstreamOutputOption,
} from '@area/shared';
import { Search } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { useLanguage } from '@/shared/i18n/useLanguage';

type Group = {
  sourceId: string;
  title: string;
  options: UpstreamOutputOption[];
};

/**
 * Lists the outputs of the steps that run before the field being edited,
 * grouped by step. ↑↓ move, Enter inserts, Esc closes.
 */
export function VariablePicker({
  about,
  options,
  stepLabels,
  onSelect,
  onClose,
}: {
  about: About;
  options: ReadonlyArray<UpstreamOutputOption>;
  /** Visible label of each upstream step, by node id ("trigger" for the trigger). */
  stepLabels: Readonly<Record<string, string>>;
  onSelect: (option: UpstreamOutputOption) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const titleId = useId();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const filterRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    filterRef.current?.focus();
  }, []);

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const result: Group[] = [];
    for (const option of options) {
      const haystack =
        `${option.reference} ${option.field.description ?? ''}`.toLowerCase();
      if (needle && !haystack.includes(needle)) continue;
      let group = result.find(g => g.sourceId === option.sourceId);
      if (!group) {
        const kind = option.sourceId === 'trigger' ? 'trigger' : 'reaction';
        const match = findNodeDefinition(about, {
          kind,
          type: option.sourceName,
        });
        const node = match
          ? `${serviceDisplayName(match.service.name, language)} ${nodeDisplayName(match.nodeDef, language)}`
          : option.sourceName;
        const label = stepLabels[option.sourceId] ?? option.sourceId;
        group = {
          sourceId: option.sourceId,
          title: `${label} · ${node}`,
          options: [],
        };
        result.push(group);
      }
      group.options.push(option);
    }
    return result;
  }, [about, language, options, query, stepLabels]);

  const flat = groups.flatMap(group => group.options);
  const current = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (index: number) => `${listId}-option-${index}`;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(Math.min(current + 1, flat.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(Math.max(current - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (flat[current]) onSelect(flat[current]);
    } else if (event.key === 'Tab') {
      onClose();
    }
  };

  let index = -1;

  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
      className="absolute top-full right-0 z-40 mt-1.5 w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-[14px] border-2 border-ink-strong bg-card text-left shadow-[5px_5px_0_var(--shadow)]"
    >
      <h4 id={titleId} className="sr-only">
        {t('builder.picker.title')}
      </h4>
      <div className="relative border-b p-2">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-4.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={filterRef}
          type="text"
          role="combobox"
          aria-label={t('builder.picker.filterLabel')}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={
            flat.length > 0 ? optionId(current) : undefined
          }
          aria-autocomplete="list"
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setActive(0);
          }}
          placeholder={t('builder.picker.filterPlaceholder')}
          className="h-9 w-full rounded-md border border-input bg-card pr-3 pl-8 text-sm"
        />
      </div>

      <p
        role="status"
        className="px-3 py-4 text-center text-sm text-muted-foreground empty:sr-only"
      >
        {flat.length === 0 &&
          (options.length === 0
            ? t('builder.picker.none')
            : t('builder.picker.empty', { query }))}
      </p>
      <div
        id={listId}
        role="listbox"
        aria-label={t('builder.picker.listLabel')}
        className={cn(
          'max-h-72 overflow-y-auto py-1',
          flat.length === 0 && 'hidden',
        )}
      >
        {groups.map(group => (
          <div key={group.sourceId} role="group" aria-label={group.title}>
            <div
              aria-hidden="true"
              className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground"
            >
              {group.title}
            </div>
            {group.options.map(option => {
              index += 1;
              const position = index;
              const selected = position === current;
              return (
                <div
                  key={option.token}
                  id={optionId(position)}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={event => event.preventDefault()}
                  onMouseEnter={() => setActive(position)}
                  onClick={() => onSelect(option)}
                  className={cn(
                    'mx-1 flex cursor-pointer flex-wrap items-baseline gap-x-2 rounded-md px-2 py-1.5',
                    selected && 'bg-link-soft',
                  )}
                >
                  <span className="font-mono text-[13px] font-medium text-foreground">
                    {option.field.key}
                  </span>
                  <span className="rounded-sm bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">
                    {option.field.type}
                  </span>
                  {option.field.description && (
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {option.field.description}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 border-t bg-muted px-3 py-2 text-xs text-muted-foreground">
        <span>{t('builder.picker.footer')}</span>
        <span aria-hidden="true" className="shrink-0 font-mono">
          {t('builder.picker.keys')}
        </span>
      </div>
    </div>
  );
}
