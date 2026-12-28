# ADR 0009: Triggers poll with a cursor; webhooks are left for later

**Status:** Accepted (replaces the webhook part of [ADR 0003](0003-workflow-engine-broker.md))
**Date:** 2026-12-26 (records what was decided while building the scheduler and the first connectors)

## Why a record

ADR 0003 and the v1 architecture planned hooks by polling **and** webhooks. We built only polling. Every trigger and the scheduler depend on this choice, and an evaluator can fairly ask why events are not pushed.

## Context

- A webhook needs a public HTTPS address that GitHub, Notion or Spotify can reach. In development each of us runs the stack on `localhost`, which no provider can reach.
- Some services offer no webhooks for what we need: Spotify Liked Songs, OpenWeather, a Gmail search.
- A received webhook must be checked (signature, replay) and deduplicated. A poll needs dedup too.

## Decision

- **The scheduler is the only caller of `Poll`**, every 30 s, as a single leader (`pg_try_advisory_lock`) ([`scheduler.go`](../../server/internal/scheduler/scheduler.go)).
- **Each trigger returns its events and a new cursor.** The first poll only records the cursor, so old events never start runs. The cursor and the new runs are written in one transaction, and `UNIQUE (workflow_id, external_event_id)` drops an event seen twice.
- **`HandleWebhook` stays in the interface** ([`node.go`](../../server/internal/node/node.go)), and every trigger embeds `node.NoWebhook`. No route receives webhooks.

## Alternatives considered

| Option | Why not here |
|---|---|
| **Webhooks for services that have them, polling for the rest** | Needs a public address and a tunnel (ngrok or similar) for every developer and for the defense. Two paths to test per service, and signature checks for each provider |
| **Webhooks only** | Impossible for Spotify, OpenWeather and Gmail search |
| **Polling every few seconds** | Closer to real time, but it spends the providers' rate limits (GitHub: 5,000 calls per hour per user) on workflows that rarely fire |

## Consequences

- **Positive:** works on any laptop with no public URL. One code path per trigger, tested against a fake API. A crash between a poll and its write can only make the next poll read the same events again (`TestSameEventTwiceMakesOneRun`).
- **Negative (accepted):** a trigger fires up to 30 s after the event (OpenWeather up to 10 minutes, to stay in its free plan). Each enabled workflow costs one call per poll even when nothing happens. A trigger that reads a list (50 items) loses the oldest events if more than that arrive between two polls.
- **Follow-up:** if the server gets a public address, a webhook route can call `HandleWebhook` and insert runs with the same unique key, without changing the engine.

## Under the main alternative (webhooks where possible)

GitHub triggers would fire within a second. The api would expose `/hooks/<service>/<workflow>` routes, check HMAC signatures and timestamps, and register the webhook on the provider when a workflow is saved (and remove it when the workflow is deleted or the service unlinked). A missed delivery while the server is down would be lost unless we also polled, so in practice we would keep the poller as a safety net and have two paths to maintain.
