type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${prefix}${key}`, value] as [string, string]]
      : leaves(value, `${prefix}${key}.`),
  );
}

const normalise = (text: string) => text.replace(/\s+/g, ' ').trim();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Test helper: returns a function that keeps, from the texts of a screen shown
 * in Spanish, the ones that are still English. A text is English when it is an
 * English i18n value (with any parameters) or one of `serverTexts`, such as the
 * descriptions in `/about.json`. Values that are also valid Spanish are ignored.
 */
export function leftoverEnglish(
  en: Tree,
  es: Tree,
  serverTexts: ReadonlyArray<string> = [],
): (texts: ReadonlyArray<string>) => string[] {
  const spanish = new Set(leaves(es).map(([, value]) => normalise(value)));
  const english = [...leaves(en).map(([, value]) => value), ...serverTexts]
    .map(normalise)
    .filter(value => !spanish.has(value))
    // Nothing but parameters and punctuation matches any text.
    .filter(value => /[a-z]{2}/i.test(value.replace(/\{\{.*?\}\}/g, '')))
    .map(
      value =>
        new RegExp(
          `^${value
            .split(/\{\{.*?\}\}|<\/?\d+>/)
            .map(escape)
            .join('.+')}$`,
          's',
        ),
    );
  return texts =>
    texts.map(normalise).filter(text => english.some(re => re.test(text)));
}

/** Problems that type-checking cannot see: extra keys, different parameters, untranslated or empty values. */
export function translationProblems(
  en: Tree,
  es: Tree,
  sameInBoth: ReadonlyArray<string> = [],
): string[] {
  const enByKey = new Map(leaves(en));
  const esByKey = new Map(leaves(es));
  const params = (text: string) =>
    (text.match(/\{\{.*?\}\}|<\/?\d+>/g) ?? []).sort().join();
  const problems: string[] = [];
  for (const [key, value] of enByKey) {
    const translated = esByKey.get(key);
    if (translated === undefined) problems.push(`${key}: missing in es`);
    else if (!value || !translated) problems.push(`${key}: empty`);
    else if (params(value) !== params(translated))
      problems.push(`${key}: different parameters`);
    else if (value === translated && !sameInBoth.includes(key))
      problems.push(`${key}: not translated`);
  }
  for (const key of esByKey.keys()) {
    if (!enByKey.has(key)) problems.push(`${key}: missing in en`);
  }
  return problems;
}
