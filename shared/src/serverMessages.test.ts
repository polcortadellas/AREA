import { describe, expect, it } from 'vitest';

import enCommon from '../../web/src/shared/i18n/locales/en/common.json';
import esCommon from '../../web/src/shared/i18n/locales/es/common.json';
import en from './i18n/locales/en/serverMessages.json';
import es from './i18n/locales/es/serverMessages.json';
import { SERVER_MESSAGE_PATTERNS } from './serverMessagePatterns';
import {
  translateServerMessage,
  type ServerMessageKey,
  type ServerMessageTranslator,
} from './serverMessages';

const texts = { en, es };

function translate(message: string, language: 'en' | 'es') {
  const t: ServerMessageTranslator = (key, params) =>
    texts[language][key].replace(/\{\{(\w+)\}\}/g, (_, name) => params[name]);
  return translateServerMessage(message, language, t);
}

/** One real message per key, copied from the Go sources. */
const SAMPLES: Record<Exclude<ServerMessageKey, 'unknown'>, string> = {
  nodeFailed: 'node create: interrupted',
  retriesExhausted: 'retries exhausted after 5 attempts: interrupted',
  nodeIdNotAllowed: 'node id "trigger" is not allowed',
  nodeTwice: 'node appears twice',
  oneTrigger: 'a workflow has exactly one trigger',
  needsTrigger: 'a workflow needs a trigger',
  unknownTrigger: 'unknown trigger "github.gone"',
  unknownReaction: 'unknown reaction "github.gone"',
  unknownOperator: 'unknown operator "is", want one of equal, not_equal',
  unknownKind: 'unknown kind "loop"',
  edgeMissingNode: 'edge a -> b points to a missing node',
  edgeToTrigger: 'edge a -> start: nothing can point to the trigger',
  edgeNeedsBranch:
    'edge a -> b: an edge leaving a condition needs branch "true" or "false"',
  edgeNoBranch: 'edge a -> b: only a condition has branches',
  branchesReconverge: 'several incoming edges: branches cannot reconverge',
  branchTwice: 'branch "true" has more than one edge',
  trueBranchEmpty: 'branch "true" is empty',
  falseBranchEmpty: 'branch "false" is empty',
  notConnected: 'not connected to the trigger',
  malformedReference: '"body" has a malformed {{ node.key }} reference',
  referenceNotBefore:
    '"body": {{ later.url }} must point to a node that runs before this one',
  referenceNoOutput: '"body": node "trigger" does not declare output "nope"',
  required: 'invalid config: "repo" is required',
  mustBeNumber: 'invalid config: "issue_number" must be a number',
  mustBeString: 'invalid config: "repo" must be a string',
  mustBeBoolean: 'invalid config: "silent" must be a boolean',
  notAParameter: 'invalid config: "colour" is not a parameter of this node',
  emptyField: 'invalid config: title is empty',
  noReferences: 'invalid config: query cannot use {{ }} references',
  repoFormat: 'invalid config: repo must look like owner/name',
  repoLoop:
    'invalid config: repo is a/b, the repository the new_issue trigger watches, so every issue created would start this workflow again',
  issueNumber: 'invalid config: issue_number must be a positive whole number',
  minutesRange:
    'invalid config: minutes must be a whole number from 1 to 10080',
  timeFormat: 'invalid config: time must look like HH:MM, from 00:00 to 23:59',
  timezoneName:
    'invalid config: timezone must be a time zone name, like Europe/Paris or UTC',
  ownEmail: 'invalid config: to must be your own verified e-mail address',
  oneEmail:
    'invalid config: to must be one e-mail address, like name@example.com',
  webhookUrl:
    'invalid config: webhook_url must look like https://discord.com/api/webhooks/<id>/<token>',
  channelId:
    'invalid config: channel_id must be a Discord channel ID (digits only)',
  noDiscordBot:
    'invalid config: this server has no Discord bot, DISCORD_BOT_TOKEN is not set',
  spotifyTrack: 'invalid config: track must be a Spotify track ID, URI or link',
  spotifyPlaylist:
    'invalid config: playlist must be a Spotify playlist ID, URI or link',
  nodeNotRun: '"body": node "create" has not run',
  missingOutput: '"body": node "create" did not return required output "url"',
  needsList: 'contains_any needs a comma-separated list, got ","',
  needsNumbers: 'greater_than needs two numbers, got "a" and "2"',
  noTrigger: 'workflow 6f1c2f0e-0000-4000-8000-000000000000 has no trigger',
  interrupted: 'interrupted',
  workerStopped: 'the worker stopped during the run',
  notLinked: 'github: the account is not linked',
  relink:
    'google: access was refused, link Google again on the Services page to grant Gmail and Drive access (403 Forbidden)',
  spotifyAllowlist:
    'spotify: this Spotify account is not allowed to use the app yet: the team must add it in the Spotify developer dashboard (User Management)',
  spotifyPremium:
    'spotify: the owner of the Spotify app needs an active Premium subscription; after subscribing it can take a few hours to work',
  notionDatabase:
    'invalid config: database must be a Notion database ID or link',
  notionNotShared:
    'notion: database not found: share it with the AREA integration (in Notion: ... > Connections), or link Notion again and select it',
  weatherPlace: 'invalid config: give a city, or lat and lon',
  weatherCoordinates:
    'invalid config: lat must be from -90 to 90 and lon from -180 to 180',
  weatherThreshold:
    'invalid config: threshold must be a number of °C from -100 to 100',
  weatherNotFound: 'openweather: location not found (city not found)',
  weatherKey:
    'openweather: the server has no OPENWEATHER_API_KEY, see .env.example',
  discordBotToken:
    'discord: the bot token was refused, check DISCORD_BOT_TOKEN',
  discordBotPermissions:
    'discord: the bot cannot read this channel: invite it to the server and give it View Channel and Read Message History',
  discordUnknownChannel:
    'discord: unknown channel, or the bot is not in its server',
  noMailSender: 'email: no mail sender is configured',
  unexpectedResponse: 'github: unexpected response',
  cannotBuildRequest: 'discord: cannot build the request',
  timeout: 'github: Post "https://api.github.com/x": context deadline exceeded',
  httpError: 'github: 404 Not Found',
  network: 'discord: dial tcp: lookup discord.com: no such host',
  refreshFailed: 'spotify: refresh spotify: provider answered 503 ',
};

describe('translateServerMessage', () => {
  it.each(Object.entries(SAMPLES))('recognises %s', (key, message) => {
    const seen: string[] = [];
    translateServerMessage(message, 'es', k => {
      seen.push(k);
      return '';
    });
    // Wrappers translate their cause first, so the message's own key comes last.
    expect(seen.at(-1)).toBe(key);
    expect(seen).not.toContain('unknown');
  });

  it('fills every placeholder in both languages', () => {
    for (const message of Object.values(SAMPLES)) {
      for (const language of ['en', 'es'] as const) {
        expect(translate(message, language)).not.toMatch(/undefined|\{\{\w/);
      }
    }
  });

  it('has a sample and a pattern for every key, in both languages', () => {
    const keys = [...Object.keys(SAMPLES), 'unknown'].sort();
    expect(Object.keys(en).sort()).toEqual(keys);
    expect(Object.keys(es).sort()).toEqual(keys);
    expect(
      [...SERVER_MESSAGE_PATTERNS.map(p => p.key), 'unknown'].sort(),
    ).toEqual(keys);
  });

  it('translates each problem of a configuration', () => {
    expect(
      translate(
        'invalid config: "repo" is required; "colour" is not a parameter of this node',
        'es',
      ),
    ).toBe(
      '«Repositorio» es obligatorio. «colour» no es un parámetro de este paso.',
    );
  });

  it('names a field as its form does', () => {
    const minutes =
      'invalid config: minutes must be a whole number from 1 to 9';
    expect(translate(minutes, 'es')).toBe(
      '«Minutos» debe ser un número entero de 1 a 9.',
    );
    expect(translate(minutes, 'en')).toBe(
      '"Minutes" must be a whole number from 1 to 9.',
    );
    expect(translate('"right" is required', 'es')).toBe(
      '«Comparar con» es obligatorio.',
    );
  });

  it('uses the labels of the condition form', () => {
    for (const [language, common] of [
      ['en', enCommon],
      ['es', esCommon],
    ] as const) {
      const { leftLabel, opLabel, rightLabel } = common.builder.condition;
      for (const [key, label] of [
        ['left', leftLabel],
        ['op', opLabel],
        ['right', rightLabel],
      ]) {
        expect(translate(`"${key}" is required`, language)).toContain(label);
      }
    }
  });

  it('translates the error inside a failed step and its retries', () => {
    expect(
      translate(
        'node create: retries exhausted after 3 attempts: github: 503 Service Unavailable',
        'es',
      ),
    ).toBe(
      'Paso create: Reintentos agotados tras 3 intentos: GitHub respondió con el error 503: Service Unavailable',
    );
  });

  it('marks a message it does not know as a technical detail', () => {
    expect(translate('load nodes: boom', 'es')).toBe(
      'Detalle técnico: load nodes: boom',
    );
    expect(translate('load nodes: boom', 'en')).toBe('load nodes: boom');
  });
});
