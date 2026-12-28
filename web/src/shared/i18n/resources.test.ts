import { translationProblems } from '@area/shared/testing/leftoverEnglish';
import { describe, expect, it } from 'vitest';

import { resources } from './resources';

describe('translations', () => {
  it('are complete in English and Spanish', () => {
    expect(
      translationProblems(resources.en.common, resources.es.common, [
        'appName',
        'layout.tagline',
        'dashboard.history.notAvailable',
      ]),
    ).toEqual([]);
  });

  it('reports a missing, extra, empty, untranslated or mismatched text', () => {
    expect(
      translationProblems(
        { a: 'One', b: 'Two', c: 'Hi {{name}}', d: 'Same', e: 'Five' },
        { a: 'Uno', c: 'Hola {{nombre}}', d: 'Same', e: '', z: 'Zeta' },
      ),
    ).toEqual([
      'b: missing in es',
      'c: different parameters',
      'd: not translated',
      'e: empty',
      'z: missing in en',
    ]);
  });
});
