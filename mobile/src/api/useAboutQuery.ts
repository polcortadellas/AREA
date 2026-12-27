import { localizeAbout, type About } from '@area/shared';
import { useMemo } from 'react';

import { useLanguage } from '../i18n';
import { useApiQuery, type QueryState } from './useApiQuery';

/** `/about.json` with its descriptions in the current language. A switch needs no new request. */
export function useAboutQuery() {
  const language = useLanguage();
  const { state: raw, reload } = useApiQuery<About>('/about.json');
  const state = useMemo<QueryState<About>>(
    () =>
      raw.status === 'loaded'
        ? { status: 'loaded', data: localizeAbout(raw.data, language) }
        : raw,
    [raw, language],
  );
  return { state, reload };
}
