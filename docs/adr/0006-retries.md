# ADR 0006: Bounded retries kept in PostgreSQL

**Status:** Accepted
**Date:** 2026-12-04

## Why a record

It is criterion 1, 2 and 6 of ENG-RETRY, and the evaluator must know the expected attempt count and delays before provoking a failure. It also changes how a run moves between `PENDING` and `RUNNING`, which ADR 0003 described as one way.

## Context

A REAction calls a third-party API (Discord, GitHub, SMTP). Such calls fail for a moment (a timeout, a 503, a 429 rate limit) much more often than for good. Until now the first failure was final. Retrying must not repeat steps that already succeeded, must not keep a worker goroutine asleep for a minute, and must not need another broker.

## Decision

**Policy.** A reaction that fails with a transient error is tried at most `RETRY_MAX_ATTEMPTS` times in total, the first try included. The wait after attempt *n* is "full jitter": a random value in `[0, min(RETRY_MAX_DELAY, RETRY_BASE_DELAY × 2^(n-1))]`. When the provider sends `Retry-After` (seconds or an HTTP date) and it is longer, it wins.

| Variable | Default | With the defaults |
|---|---|---|
| `RETRY_MAX_ATTEMPTS` | 5 | 1 try + 4 retries |
| `RETRY_BASE_DELAY` | 2s | waits at most 2 s, 4 s, 8 s, 16 s |
| `RETRY_MAX_DELAY` | 1m | cap on each wait |

So with the defaults a step that always answers 503 is tried 5 times and fails after at most 30 s of waiting (2 + 4 + 8 + 16), plus the 1 s granularity of the retry tick per attempt.

**Transient** ([`node/retry.go`](../../server/internal/node/retry.go)): network errors and timeouts (`net.Error`, `context.DeadlineExceeded`), HTTP 429 and 5xx. Everything else fails at once: other 4xx, an invalid config, a missing `{{ }}` key, an unlinked account. A connector opts in by wrapping its non-2xx error with `node.HTTPError(resp, err)`.

**Where the wait lives.** The engine records the step as `PENDING` with `attempt`, the error and `next_retry_at`, and returns `worker.RetryLater{At}`. The worker sets the run back to `PENDING` with `runs.retry_at` and acknowledges the message, so the goroutine is free at once. Every second (`RetryEvery`) each worker runs `UPDATE runs SET retry_at = NULL WHERE status = 'PENDING' AND retry_at <= now() RETURNING id` and enqueues those runs on the same Redis stream. The `UPDATE` lets only one replica take each run, and if the enqueue then fails, the run is a stale `PENDING` run that the sweep publishes again.

**Resuming.** On the next attempt the engine reads the run's `run_steps`: a reaction already `SUCCEEDED` is not executed again, its stored output is reused for `{{ }}` references.

**Exhausted.** After the last attempt the step is `FAILED` with `after N attempts: <error>`, the rest `SKIPPED`, and the run `FAILED`. Moving it to the dead-letter store (`DEAD`) and replaying it is F-05.

## Alternatives considered

- **Sleep in the worker goroutine between attempts:** the simplest code, but a worker with `WORKER_CONCURRENCY=4` and four rate-limited runs would do nothing for a minute, and a stop would lose the wait. Rejected for this project because the issue requires that waiting does not hold a worker.
- **A Redis sorted set as a delay queue (`ZADD` with the due time):** precise and cheap, but it puts the retry time in Redis, which ADR 0003 keeps as a signal only, so a lost Redis would lose the schedule. PostgreSQL already holds the run, so the due time sits next to it.
- **A retry library (e.g. `cenkalti/backoff`):** it sleeps in-process, so it has the first problem, and the formula is four lines.
- **Retry the whole run from the start:** repeats every side effect before the failing step (a second Discord message), so steps that succeeded are skipped instead.

## Consequences

- **Positive:** no extra broker or container, the wait survives a worker restart, the attempt count and next retry time are visible in the run history (`attempt`, `error`, `next_retry_at` of each step) on web and mobile.
- **Negative (accepted):**
  - Delays have a 1 s granularity (the retry tick), and a run waits more if every worker is busy.
  - Only the last attempt's error is kept per step, earlier ones are in the worker log (`worker: run will be retried`).
  - At-least-once still applies: if a provider succeeds and the worker dies before recording it, that step runs again (ADR 0003, F-05 documents the window).
  - Retry-After is not capped by `RETRY_MAX_DELAY`, a provider asking for an hour delays the run for an hour.

## Evidence

- [`engine/retry_db_test.go`](../../server/internal/engine/retry_db_test.go): with a fake Discord, 503 twice then 200 succeeds on attempt 3; 429 once succeeds on attempt 2; always 503 makes exactly `MaxAttempts` calls then `FAILED`; 400 and 404 make one call. The reaction before the failing one is called once in every case.
- [`engine/retry_test.go`](../../server/internal/engine/retry_test.go): every delay stays in `[0, ceiling]`, ceilings double and stop at the cap, `Retry-After` wins.
- [`node/retry_test.go`](../../server/internal/node/retry_test.go): which statuses and errors are transient, both `Retry-After` formats.
- [`worker/worker_test.go`](../../server/internal/worker/worker_test.go) `TestRetryLaterRunsAgainWhenDue`: a run postponed twice is executed three times, never before its retry time.

## Under the main alternative (sleep in the goroutine)

- No `retry_at` columns and no retry tick: the engine would loop around `reaction.Execute` with `time.Sleep`.
- A run would stay `RUNNING` during its waits, and `docker compose stop worker` would wait for them or cut them off.
- Throughput under a rate-limited provider would drop to zero once every consumer was sleeping.
