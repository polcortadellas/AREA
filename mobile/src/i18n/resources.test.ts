import { translationProblems } from '@area/shared/testing/leftoverEnglish';

import { resources } from './resources';

describe('translations', () => {
  // Type-checking only catches keys missing from Spanish; this also catches
  // extra keys, empty or untranslated texts and different parameters.
  it('are complete in English and Spanish', () => {
    expect(
      translationProblems(resources.en.common, resources.es.common, [
        'appName',
        'home.title',
        'workflows.itemLabel',
        'services.oauth2Badge',
        'history.notAvailable',
      ]),
    ).toEqual([]);
  });
});
