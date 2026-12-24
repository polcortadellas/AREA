import { ChevronDown, Languages } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { supportedLanguages, type Language } from './resources';

export function LanguageSwitcher({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const current = (i18n.resolvedLanguage ?? 'en') as Language;

  return (
    // A pill like the account menu: native <select> for keyboard and screen
    // readers, with its arrow replaced by our own icons.
    <div className={cn('relative flex items-center', className)}>
      <label htmlFor={id} className="sr-only">
        {t('language.label')}
      </label>
      <select
        id={id}
        value={current}
        onChange={e => void i18n.changeLanguage(e.target.value)}
        className="h-10 cursor-pointer appearance-none rounded-full border-2 border-ink-strong bg-card pr-9 pl-9 text-sm font-medium text-foreground hover:bg-muted"
      >
        {supportedLanguages.map(lng => (
          <option key={lng} value={lng} lang={lng}>
            {/* Its own name, so users find it in a UI they cannot read. */}
            {t(`language.${lng}`, { lng })}
          </option>
        ))}
      </select>
      <Languages
        aria-hidden="true"
        className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 size-4 text-muted-foreground"
      />
    </div>
  );
}
