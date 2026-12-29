import type { ServerMessageKey } from './serverMessages';

/**
 * The messages the server writes for users (workflow problems and run errors),
 * and the i18n key of each. The first match wins. Capture groups are the
 * parameters, in order; "cause" holds another message.
 */
export const SERVER_MESSAGE_PATTERNS: ReadonlyArray<{
  key: ServerMessageKey;
  pattern: RegExp;
  params: readonly string[];
}> = [
  {
    key: 'nodeFailed',
    pattern: /^node ([^\s:]+): (.+)$/s,
    params: ['node', 'cause'],
  },
  {
    key: 'retriesExhausted',
    pattern: /^retries exhausted after (\d+) attempts: (.+)$/s,
    params: ['attempts', 'cause'],
  },
  {
    key: 'nodeIdNotAllowed',
    pattern: /^node id "((?:[^"\\]|\\.)*)" is not allowed$/s,
    params: ['node'],
  },
  { key: 'nodeTwice', pattern: /^node appears twice$/s, params: [] },
  {
    key: 'oneTrigger',
    pattern: /^a workflow has exactly one trigger$/s,
    params: [],
  },
  { key: 'needsTrigger', pattern: /^a workflow needs a trigger$/s, params: [] },
  {
    key: 'unknownTrigger',
    pattern: /^unknown trigger "((?:[^"\\]|\\.)*)"$/s,
    params: ['type'],
  },
  {
    key: 'unknownReaction',
    pattern: /^unknown reaction "((?:[^"\\]|\\.)*)"$/s,
    params: ['type'],
  },
  {
    key: 'unknownOperator',
    pattern: /^unknown operator "((?:[^"\\]|\\.)*)"(?:, want one of .+)?$/s,
    params: ['operator'],
  },
  {
    key: 'unknownKind',
    pattern: /^unknown kind "((?:[^"\\]|\\.)*)"$/s,
    params: ['kind'],
  },
  {
    key: 'edgeMissingNode',
    pattern: /^edge (\S*) -> (\S*) points to a missing node$/s,
    params: ['from', 'to'],
  },
  {
    key: 'edgeToTrigger',
    pattern: /^edge (\S+) -> (\S+): nothing can point to the trigger$/s,
    params: ['from', 'to'],
  },
  {
    key: 'edgeNeedsBranch',
    pattern:
      /^edge (\S+) -> (\S+): an edge leaving a condition needs branch "true" or "false"$/s,
    params: ['from', 'to'],
  },
  {
    key: 'edgeNoBranch',
    pattern: /^edge (\S+) -> (\S+): only a condition has branches$/s,
    params: ['from', 'to'],
  },
  {
    key: 'branchesReconverge',
    pattern: /^several incoming edges: branches cannot reconverge$/s,
    params: [],
  },
  {
    key: 'branchTwice',
    pattern: /^branch "(?:true|false)" has more than one edge$/s,
    params: [],
  },
  { key: 'trueBranchEmpty', pattern: /^branch "true" is empty$/s, params: [] },
  {
    key: 'falseBranchEmpty',
    pattern: /^branch "false" is empty$/s,
    params: [],
  },
  {
    key: 'notConnected',
    pattern: /^not connected to the trigger$/s,
    params: [],
  },
  {
    key: 'malformedReference',
    pattern:
      /^"((?:[^"\\]|\\.)*)" has a malformed \{\{ node\.key \}\} reference$/s,
    params: ['field'],
  },
  {
    key: 'referenceNotBefore',
    pattern:
      /^"((?:[^"\\]|\\.)*)": (\{\{ .+ \}\}) must point to a node that runs before this one$/s,
    params: ['field', 'reference'],
  },
  {
    key: 'referenceNoOutput',
    pattern:
      /^"((?:[^"\\]|\\.)*)": node "((?:[^"\\]|\\.)*)" does not declare output "((?:[^"\\]|\\.)*)"$/s,
    params: ['field', 'node', 'output'],
  },
  {
    key: 'required',
    pattern: /^"((?:[^"\\]|\\.)*)" is required$/s,
    params: ['field'],
  },
  {
    key: 'mustBeNumber',
    pattern: /^"((?:[^"\\]|\\.)*)" must be a number$/s,
    params: ['field'],
  },
  {
    key: 'mustBeString',
    pattern: /^"((?:[^"\\]|\\.)*)" must be a string$/s,
    params: ['field'],
  },
  {
    key: 'mustBeBoolean',
    pattern: /^"((?:[^"\\]|\\.)*)" must be a boolean$/s,
    params: ['field'],
  },
  {
    key: 'notAParameter',
    pattern: /^"((?:[^"\\]|\\.)*)" is not a parameter of this node$/s,
    params: ['field'],
  },
  { key: 'emptyField', pattern: /^(name|title) is empty$/s, params: ['field'] },
  {
    key: 'noReferences',
    pattern: /^(\w+) cannot use \{\{ \}\} references$/s,
    params: ['field'],
  },
  {
    key: 'repoFormat',
    pattern: /^(repo) must look like owner\/name$/s,
    params: ['field'],
  },
  {
    key: 'repoLoop',
    pattern:
      /^(repo) is (\S+), the repository the new_issue trigger watches, so .+$/s,
    params: ['field', 'repo'],
  },
  {
    key: 'issueNumber',
    pattern: /^(issue_number) must be a (?:positive whole )?number$/s,
    params: ['field'],
  },
  {
    key: 'minutesRange',
    pattern: /^(minutes|hours) must be a whole number from 1 to (\d+)$/s,
    params: ['field', 'max'],
  },
  {
    key: 'timeFormat',
    pattern: /^(time) must look like HH:MM, from 00:00 to 23:59$/s,
    params: ['field'],
  },
  {
    key: 'timezoneName',
    pattern:
      /^(timezone) must be a time zone name, like Europe\/Paris or UTC$/s,
    params: ['field'],
  },
  {
    key: 'ownEmail',
    pattern: /^(to) must be your own verified e-mail address$/s,
    params: ['field'],
  },
  {
    key: 'oneEmail',
    pattern: /^(to) must be one e-mail address, like name@example\.com$/s,
    params: ['field'],
  },
  {
    key: 'webhookUrl',
    pattern: /^(webhook_url) must look like (\S+)$/s,
    params: ['field', 'example'],
  },
  {
    key: 'channelId',
    pattern: /^(channel_id) must be a Discord channel ID \(digits only\)$/s,
    params: ['field'],
  },
  {
    key: 'noDiscordBot',
    pattern: /^this server has no Discord bot, DISCORD_BOT_TOKEN is not set$/s,
    params: [],
  },
  {
    key: 'spotifyTrack',
    pattern: /^(track) must be a Spotify track ID, URI or link$/s,
    params: ['field'],
  },
  {
    key: 'spotifyPlaylist',
    pattern: /^(playlist) must be a Spotify playlist ID, URI or link$/s,
    params: ['field'],
  },
  {
    key: 'nodeNotRun',
    pattern: /^"((?:[^"\\]|\\.)*)": node "((?:[^"\\]|\\.)*)" has not run$/s,
    params: ['field', 'node'],
  },
  {
    key: 'missingOutput',
    pattern:
      /^"((?:[^"\\]|\\.)*)": node "((?:[^"\\]|\\.)*)" did not return required output "((?:[^"\\]|\\.)*)"$/s,
    params: ['field', 'node', 'output'],
  },
  {
    key: 'needsList',
    pattern: /^(\w+) needs a comma-separated list, got "((?:[^"\\]|\\.)*)"$/s,
    params: ['operator', 'value'],
  },
  {
    key: 'needsNumbers',
    pattern:
      /^(\w+) needs two numbers, got "((?:[^"\\]|\\.)*)" and "((?:[^"\\]|\\.)*)"$/s,
    params: ['operator', 'left', 'right'],
  },
  { key: 'noTrigger', pattern: /^workflow \S+ has no trigger$/s, params: [] },
  { key: 'interrupted', pattern: /^interrupted$/s, params: [] },
  {
    key: 'workerStopped',
    pattern: /^the worker stopped during the run$/s,
    params: [],
  },
  {
    key: 'notLinked',
    pattern:
      /^([a-z][a-z0-9_]*): (?:the account is not linked|service not linked)$/s,
    params: ['service'],
  },
  {
    key: 'relink',
    pattern:
      /^([a-z][a-z0-9_]*): (?:access was refused, link .+|service must be linked again|stored token cannot be decrypted, .+)$/s,
    params: ['service'],
  },
  {
    key: 'spotifyAllowlist',
    pattern:
      /^spotify: this Spotify account is not allowed to use the app yet.+$/s,
    params: [],
  },
  {
    key: 'spotifyPremium',
    pattern:
      /^spotify: the owner of the Spotify app needs an active Premium subscription.+$/s,
    params: [],
  },
  {
    key: 'notionDatabase',
    pattern: /^(database) must be a Notion database ID or link$/s,
    params: ['field'],
  },
  {
    key: 'notionNotShared',
    pattern: /^notion: database not found: .+$/s,
    params: [],
  },
  {
    key: 'weatherPlace',
    pattern:
      /^give (?:a city, or lat and lon|either city or lat and lon, not both)$/s,
    params: [],
  },
  {
    key: 'weatherCoordinates',
    pattern: /^lat must be from -90 to 90 and lon from -180 to 180$/s,
    params: [],
  },
  {
    key: 'weatherThreshold',
    pattern: /^(threshold) must be a number of °C from -100 to 100$/s,
    params: ['field'],
  },
  {
    key: 'weatherNotFound',
    pattern: /^openweather: location not found.*$/s,
    params: [],
  },
  {
    key: 'weatherKey',
    pattern:
      /^openweather: the server(?: has no OPENWEATHER_API_KEY|'s API key was refused).*$/s,
    params: [],
  },
  {
    key: 'discordBotToken',
    pattern: /^discord: the bot token was refused, .+$/s,
    params: [],
  },
  {
    key: 'discordBotPermissions',
    pattern: /^discord: the bot cannot read this channel: .+$/s,
    params: [],
  },
  {
    key: 'discordUnknownChannel',
    pattern: /^discord: unknown channel, or the bot is not in its server$/s,
    params: [],
  },
  {
    key: 'noMailSender',
    pattern: /^email: no mail sender is configured$/s,
    params: [],
  },
  {
    key: 'unexpectedResponse',
    pattern: /^([a-z][a-z0-9_]*): unexpected response$/s,
    params: ['service'],
  },
  {
    key: 'cannotBuildRequest',
    pattern: /^([a-z][a-z0-9_]*): cannot build the request$/s,
    params: ['service'],
  },
  {
    key: 'httpError',
    pattern: /^([a-z][a-z0-9_]*): ([1-5]\d\d) (.+)$/s,
    params: ['service', 'status', 'detail'],
  },
  {
    key: 'timeout',
    pattern:
      /^([a-z][a-z0-9_]*): .*(?:deadline exceeded|[Tt]imeout|timed out).*$/s,
    params: ['service'],
  },
  {
    key: 'network',
    pattern:
      /^([a-z][a-z0-9_]*): .*(?:dial tcp|connection re(?:fused|set)|no such host|EOF|reading the response).*$/s,
    params: ['service'],
  },
  {
    key: 'refreshFailed',
    pattern: /^([a-z][a-z0-9_]*): refresh .+$/s,
    params: ['service'],
  },
];
