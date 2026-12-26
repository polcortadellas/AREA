import { describe, expect, it } from 'vitest';

import {
  fieldLabel,
  localizeAbout,
  nodeDisplayName,
  serviceDisplayName,
} from './localize';
import type { About, AboutNode } from './model';

const node = (type: string, inputs: string[] = []): AboutNode => ({
  name: type.split('.')[1],
  type,
  description: 'Server text.',
  inputs: inputs.map(key => ({
    key,
    type: 'string',
    required: true,
    description: 'Server field text.',
  })),
  outputs: [],
});

const about: About = {
  client: { host: '127.0.0.1' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'github',
        description: 'Server service text.',
        oauth2: true,
        actions: [node('github.new_issue', ['repo', 'added_later'])],
        reactions: [node('github.not_translated_yet', ['repo'])],
      },
      {
        name: 'weather',
        description: 'Unknown service.',
        oauth2: false,
        actions: [],
        reactions: [],
      },
    ],
  },
};

describe('localizeAbout', () => {
  it('returns the same object in English, the language of the server', () => {
    expect(localizeAbout(about, 'en')).toBe(about);
  });

  it('translates descriptions and leaves identifiers alone', () => {
    const github = localizeAbout(about, 'es').server.services[0];
    expect(github.name).toBe('github');
    expect(github.description).toBe('Repositorios e incidencias de GitHub.');
    expect(github.actions[0]).toMatchObject({
      name: 'new_issue',
      type: 'github.new_issue',
      description: 'Se abre una incidencia nueva en un repositorio.',
    });
    expect(github.actions[0].inputs[0]).toMatchObject({
      key: 'repo',
      description: 'Repositorio, como propietario/nombre.',
    });
  });

  it('keeps the text of the server for a service, node or field without a translation', () => {
    const [github, weather] = localizeAbout(about, 'es').server.services;
    expect(github.actions[0].inputs[1].description).toBe('Server field text.');
    expect(github.reactions[0].description).toBe('Server text.');
    expect(weather.description).toBe('Unknown service.');
  });
});

describe('localized names', () => {
  it('follows the language', () => {
    expect(serviceDisplayName('timer', 'en')).toBe('Timer');
    expect(serviceDisplayName('timer', 'es')).toBe('Temporizador');
    expect(fieldLabel('subject', 'en')).toBe('Subject');
    expect(fieldLabel('subject', 'es')).toBe('Asunto');
    expect(nodeDisplayName(node('github.new_issue'), 'en')).toBe('New issue');
    expect(nodeDisplayName(node('github.new_issue'), 'es')).toBe(
      'Nueva incidencia',
    );
  });

  it('falls back to a readable key', () => {
    expect(serviceDisplayName('weather', 'es')).toBe('Weather');
    expect(fieldLabel('added_later', 'es')).toBe('Added later');
    expect(nodeDisplayName(node('github.not_translated_yet'), 'es')).toBe(
      'Not translated yet',
    );
  });
});
