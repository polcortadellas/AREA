import enServerMessages from '@area/shared/i18n/locales/en/serverMessages.json';
import esServerMessages from '@area/shared/i18n/locales/es/serverMessages.json';

import enCommon from './locales/en/common.json';
import esCommon from './locales/es/common.json';

export const defaultNS = 'common';

export const supportedLanguages = ['en', 'es'] as const;
export type Language = (typeof supportedLanguages)[number];

export function isLanguage(value: unknown): value is Language {
  return supportedLanguages.includes(value as Language);
}

// Texts for the server's own messages live in shared/, next to the code that recognises them.
const en = { ...enCommon, serverMessages: enServerMessages };
const es = { ...esCommon, serverMessages: esServerMessages };

/**
 * One JSON file per namespace and language. English is the source of truth:
 * the `satisfies` check fails type-checking if Spanish is missing a key.
 */
export const resources = {
  en: { common: en },
  es: { common: es satisfies typeof en },
} as const;
