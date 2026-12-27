import { useTranslation } from 'react-i18next';

import type { Language } from './resources';

/** The language on screen ("es", never "es-MX"). Re-renders when it changes. */
export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return (i18n.resolvedLanguage ?? 'en') as Language;
}
