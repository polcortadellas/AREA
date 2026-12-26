import { localizeAbout, type About } from '@area/shared';
import { useCallback } from 'react';

import { useLanguage } from '@/shared/i18n/useLanguage';
import { useGetAbout } from './generated/system/system';

/** `/about.json` with its descriptions in the current language. A switch needs no new request. */
export function useAbout() {
  const language = useLanguage();
  const select = useCallback(
    (about: About) => localizeAbout(about, language),
    [language],
  );
  return useGetAbout({ query: { select } });
}
