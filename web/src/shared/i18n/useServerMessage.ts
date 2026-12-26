import { translateServerMessage } from '@area/shared';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useLanguage } from './useLanguage';

/** Translates a message the server wrote in English (workflow problem or run error). */
export function useServerMessage(): (message: string) => string {
  const { t } = useTranslation();
  const language = useLanguage();
  return useCallback(
    (message: string) =>
      translateServerMessage(message, language, (key, params) =>
        t(`serverMessages.${key}`, { replace: params }),
      ),
    [language, t],
  );
}
