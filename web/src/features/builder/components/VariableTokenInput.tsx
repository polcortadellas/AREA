import {
  appendKeyToken,
  type About,
  type UpstreamOutputOption,
} from '@area/shared';
import { Plus } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { VariablePicker } from './VariablePicker';

const TOKEN = /(\{\{\s*[a-z0-9_]+\.[a-z0-9_]+\s*\}\})/gi;

/** The value with every {{ node.key }} token highlighted, for the backdrop. */
function highlight(value: string): ReactNode {
  return value.split(TOKEN).map((part, index) =>
    index % 2 === 1 ? (
      // The field's own text sits on top, so the chip is the soft lime with a
      // primary-edge outline: readable in both themes (lime itself is fill-only
      // and would put light text on lime in dark mode).
      <mark
        key={index}
        className="rounded-sm bg-primary-soft text-transparent shadow-[inset_0_0_0_1px_var(--primary-edge)]"
      >
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

/**
 * A text field whose {{ node.key }} tokens show as highlights, with an
 * "Insert variable" button that opens the picker. The field itself stays a
 * native input or textarea: the highlights are drawn on a backdrop behind it.
 */
export function VariableTokenInput({
  id,
  value,
  onChange,
  multiline = false,
  invalid = false,
  describedBy,
  fieldLabel,
  about,
  upstreamOutputs = [],
  stepLabels = {},
  inputMode,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Visible label of the field, for the insert button's name. */
  fieldLabel: string;
  about?: About;
  upstreamOutputs?: ReadonlyArray<UpstreamOutputOption>;
  stepLabels?: Readonly<Record<string, string>>;
  inputMode?: 'text' | 'decimal';
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const caretRef = useRef<number | null>(null);
  const pickerRootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!pickerRootRef.current?.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const syncScroll = () => {
    if (!fieldRef.current || !backdropRef.current) return;
    backdropRef.current.scrollTop = fieldRef.current.scrollTop;
    backdropRef.current.scrollLeft = fieldRef.current.scrollLeft;
  };

  const insert = (option: UpstreamOutputOption) => {
    const caret = caretRef.current;
    const next =
      caret === null || caret >= value.length
        ? appendKeyToken(value, option.token)
        : value.slice(0, caret) + option.token + value.slice(caret);
    onChange(next);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const shared = cn(
    'w-full rounded-md border px-3 text-sm leading-6',
    multiline ? 'min-h-24 py-2' : 'h-10 py-[7px]',
  );

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <div
          ref={backdropRef}
          aria-hidden="true"
          className={cn(
            shared,
            'pointer-events-none absolute inset-0 overflow-hidden border-transparent bg-card text-transparent',
            multiline ? 'break-words whitespace-pre-wrap' : 'whitespace-pre',
          )}
        >
          {highlight(value)}
          {multiline && '\n'}
        </div>
        {multiline ? (
          <textarea
            ref={fieldRef}
            id={id}
            value={value}
            rows={3}
            onChange={event => onChange(event.target.value)}
            onScroll={syncScroll}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn(
              shared,
              'relative resize-y border-input bg-transparent',
              invalid && 'border-2 border-destructive',
            )}
          />
        ) : (
          <input
            ref={fieldRef}
            id={id}
            type="text"
            inputMode={inputMode}
            value={value}
            onChange={event => onChange(event.target.value)}
            onScroll={syncScroll}
            onSelect={syncScroll}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn(
              shared,
              'relative border-input bg-transparent',
              invalid && 'border-2 border-destructive',
            )}
          />
        )}
      </div>

      {about && upstreamOutputs.length > 0 && (
        <div ref={pickerRootRef} className="relative flex justify-end">
          <button
            ref={buttonRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={t('builder.keyMap.insertLabel', { field: fieldLabel })}
            onClick={() => {
              caretRef.current = fieldRef.current?.selectionStart ?? null;
              setOpen(value => !value);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-card px-2.5 text-[13px] font-medium whitespace-nowrap text-link hover:bg-link-soft"
          >
            <Plus aria-hidden="true" className="size-4" />
            {t('builder.keyMap.insert')}
          </button>
          {open && (
            <VariablePicker
              about={about}
              options={upstreamOutputs}
              stepLabels={stepLabels}
              onSelect={insert}
              onClose={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
