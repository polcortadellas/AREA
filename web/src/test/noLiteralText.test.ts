import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd() });

/** Lints `code` as a component of the app, with the real ESLint config. */
async function problems(code: string, filePath = 'src/features/Example.tsx') {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter(m => m.ruleId === 'no-restricted-syntax');
}

const component = (jsx: string) =>
  `export function Example({ on, t }: { on: boolean; t: (key: string) => string }) { return ${jsx}; }`;

describe('lint rule against literal user-facing text', () => {
  it.each([
    '<p>Hello</p>',
    "<p>{'Hello'}</p>",
    "<p>{on ? 'On' : t('off')}</p>",
    "<p>{on && 'On'}</p>",
    '<p>{`Hello ${on}`}</p>',
    '<button aria-label="Close" />',
    "<input placeholder={on ? 'Search' : undefined} />",
  ])('rejects %s', async jsx => {
    expect(await problems(component(jsx))).toHaveLength(1);
  });

  it.each([
    "<p>{t('greeting')}</p>",
    '<button aria-label={t(\'close\')} className="font-bold" />',
    "<p>{t(on ? 'on' : 'off')} · #</p>",
  ])('accepts %s', async jsx => {
    expect(await problems(component(jsx))).toEqual([]);
  });

  it('does not apply to tests', async () => {
    expect(
      await problems(component('<p>Hello</p>'), 'src/features/A.test.tsx'),
    ).toEqual([]);
  });
});
