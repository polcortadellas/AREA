import type enServerMessages from './i18n/locales/en/serverMessages.json';
import { fieldLabel, serviceDisplayName } from './localize';
import { SERVER_MESSAGE_PATTERNS } from './serverMessagePatterns';

export type ServerMessageKey = keyof typeof enServerMessages;

/** Renders one message, for example with i18next's `t`. */
export type ServerMessageTranslator = (
  key: ServerMessageKey,
  params: Record<string, string>,
) => string;

const CONFIG_PREFIX = 'invalid config: ';

/** Labels of the condition form. A condition is not in `/about.json`, so `fieldLabel` does not know its fields. */
const CONDITION_LABELS: Record<string, Record<string, string>> = {
  en: { left: 'Value to check', op: 'Rule', right: 'Compare with' },
  es: { left: 'Valor a comprobar', op: 'Regla', right: 'Comparar con' },
};

/** The name of a field as its form shows it. */
function formLabel(key: string, language: string): string {
  return CONDITION_LABELS[language]?.[key] ?? fieldLabel(key, language);
}

/**
 * Translates a message written by the server in English: a workflow problem or
 * a run error. The server has no codes for them, so they are recognised by
 * their text. One that is not known is shown as a technical detail.
 */
export function translateServerMessage(
  message: string,
  language: string,
  translate: ServerMessageTranslator,
): string {
  if (message.startsWith(CONFIG_PREFIX)) {
    const rest = message.slice(CONFIG_PREFIX.length);
    // Schema problems are joined with "; ", and each starts with a quoted key.
    return rest
      .split(/; (?=")/)
      .map(part => translateServerMessage(part, language, translate))
      .join(' ');
  }

  for (const { key, pattern, params } of SERVER_MESSAGE_PATTERNS) {
    const match = pattern.exec(message);
    if (!match) continue;
    const values: Record<string, string> = { example: '{{ step.key }}' };
    params.forEach((name, index) => {
      const value = match[index + 1];
      values[name] =
        name === 'cause'
          ? translateServerMessage(value, language, translate)
          : name === 'service'
            ? serviceDisplayName(value, language)
            : // A key that is not a parameter has no label in the form.
              name === 'field' && key !== 'notAParameter'
              ? formLabel(value, language)
              : value;
    });
    return translate(key, values);
  }
  return translate('unknown', { detail: message });
}
