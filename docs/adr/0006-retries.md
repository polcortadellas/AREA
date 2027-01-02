# ADR 0006: Bounded retries, dead-letter store and replay, kept in PostgreSQL

**Status:** Accepted
**Date:** 2026-12-04 (dead-letter store and replay added 2026-12-08, F-05; equal jitter instead of full jitter 2026-12-29, #212)

## Why a record

It covers ENG-RETRY (criteria 1 to 7), and the evaluator must know the expected attempt count and delays before provoking a failure. It also changes how a run moves between `PENDING` and `RUNNING`, which ADR 0003 described as one way.

## Context

A REAction calls a third-party API (Discord, GitHub, SMTP). Such calls fail for a moment (a timeout, a 503, a 429 rate limit) much more often than for good. Until now the first failure was final. Retrying must not repeat steps that already succeeded, must not keep a worker goroutine asleep for a minute, and must not need another broker.

## Decision

**Policy.** A reaction that fails with a transient error is tried at most `RETRY_MAX_ATTEMPTS` times in total, the first try included. The longest wait after attempt *n* is `min(RETRY_MAX_DELAY, RETRY_BASE_DELAY × 2^(n-1))`, and the wait is "equal jitter": half of that is fixed and half is random. The half is the longest wait of the attempt before, so **each wait is at least as long as the previous one**. Once two waits in a row reach `RETRY_MAX_DELAY`, half of it would let a wait shrink, so from there the wait is exactly `RETRY_MAX_DELAY`. When the provider sends `Retry-After` (seconds or an HTTP date) and it is longer, it wins.

| Variable | Default | With the defaults |
|---|---|---|
| `RETRY_MAX_ATTEMPTS` | 5 | 1 try + 4 retries |
| `RETRY_BASE_DELAY` | 2s | waits of 1–2 s, 2–4 s, 4–8 s, 8–16 s |
| `RETRY_MAX_DELAY` | 1m | cap on each wait |

So with the defaults a step that always answers 503 is tried 5 times and fails after 15 to 30 s of waiting (from 1 + 2 + 4 + 8 to 2 + 4 + 8 + 16), plus the 1 s granularity of the retry tick per attempt.

**Transient** ([`node/retry.go`](../../server/internal/node/retry.go)): network errors and timeouts (`net.Error`, `context.DeadlineExceeded`), HTTP 429 and 5xx. Everything else fails at once: other 4xx, an invalid config, a missing `{{ }}` key, an unlinked account. A connector opts in by wrapping its non-2xx error with `node.HTTPError(resp, err)`.

**Where the wait lives.** The engine records the step as `PENDING` with `attempt`, the error and `next_retry_at`, and returns `worker.RetryLater{At}`. The worker sets the run back to `PENDING` with `runs.retry_at` and acknowledges the message, so the goroutine is free at once. Every second (`RetryEvery`) each worker runs `UPDATE runs SET retry_at = NULL WHERE status = 'PENDING' AND retry_at <= now() RETURNING id` and enqueues those runs on the same Redis stream. The `UPDATE` lets only one replica take each run, and if the enqueue then fails, the run is a stale `PENDING` run that the sweep publishes again.

**Resuming.** On the next attempt the engine reads the run's `run_steps`: a reaction already `SUCCEEDED` is not executed again, its stored output is reused for `{{ }}` references.

**Dead-letter store.** When a transient failure uses its last attempt, the step is `FAILED` (`retries exhausted after N attempts: <error>`), the rest `SKIPPED`, and the run `DEAD`. The store is the `runs` table itself: `GET /runs/dead` lists the caller's dead runs with the failed step, its error and attempts, and `GET /runs/{runId}` shows every step and the trigger payload. A permanent error (a 400, a bad config) makes the run `FAILED` instead, since retrying cannot fix it.

**Replay.** `POST /runs/{runId}/replay` accepts a `DEAD` or `FAILED` run of the caller (409 otherwise, 404 for another user's run). In one transaction it deletes the run's steps that did not succeed and puts the run back to `PENDING`, then enqueues it. The engine re-reads the workflow as it is now, reuses the outputs of the `SUCCEEDED` steps without executing them, and starts the failed step with fresh attempts.

**Idempotency.** Each step has `idempotency_key = run_id:node_id`. Skipping steps already `SUCCEEDED` on a retry or a replay is what keeps effects single. None of today's providers takes a key from the caller: Discord webhooks, GitHub's REST API and SMTP all accept the same request twice.

**Residual duplicate window.** If the provider performs the action and the worker dies (or loses the database) before `SUCCEEDED` is written, the step is executed again by the next retry or replay. It affects every side-effecting reaction: `discord.send_message`, `discord.create_forum_thread` (a second message or thread), `github.create_comment` (a second comment), `email.send` (a second e-mail). The window is the time between the provider's answer and one `UPDATE`, milliseconds in practice.

**Stuck runs.** Each execution is bounded by `RUN_TIMEOUT` (5 min). The claim writes `runs.claimed_at`, and the sweep marks `FAILED` a run still `RUNNING` more than `RUN_TIMEOUT` + 30 s after its claim (its worker died), with its `RUNNING` steps, so it can be replayed instead of staying `RUNNING` forever.

**How retry, persistence and idempotence depend on each other.** Retries are only safe because every step's result is persisted before the next one runs: that record is what lets a retry or a replay skip finished work. Persistence of the due time is what lets retries survive a restart without a broker. And the idempotence we have is exactly as good as that record: the window above is where it is not.

## Alternatives considered

- **Sleep in the worker goroutine between attempts:** the simplest code, but a worker with `WORKER_CONCURRENCY=4` and four rate-limited runs would do nothing for a minute, and a stop would lose the wait. Rejected for this project because the issue requires that waiting does not hold a worker.
- **Full jitter (a random wait from 0 to the maximum), used until 2026-12-29:** it spreads the retries more, but only the maximum grows. With the defaults, 65 % of the failed steps had a wait shorter than the one before, and ENG-RETRY asks for growing delays.
- **A Redis sorted set as a delay queue (`ZADD` with the due time):** precise and cheap, but it puts the retry time in Redis, which ADR 0003 keeps as a signal only, so a lost Redis would lose the schedule. PostgreSQL already holds the run, so the due time sits next to it.
- **A retry library (e.g. `cenkalti/backoff`):** it sleeps in-process, so it has the first problem, and the formula is four lines.
- **Retry the whole run from the start:** repeats every side effect before the failing step (a second Discord message), so steps that succeeded are skipped instead.

## Consequences

- **Positive:** no extra broker or container, the wait survives a worker restart, the attempt count and next retry time are visible in the run history (`attempt`, `error`, `next_retry_at` of each step) on web and mobile.
- **Negative (accepted):**
  - Delays have a 1 s granularity (the retry tick), and a run waits more if every worker is busy. So the growth is exact in `next_retry_at`, and the start of an attempt can come up to about 1 s later.
  - At `RETRY_MAX_DELAY` there is no random part, so runs that failed together retry together. The defaults never reach it (the longest wait is 16 s).
  - Only the last attempt's error is kept per step, earlier ones are in the worker log (`worker: run will be retried`).
  - At-least-once still applies: the residual duplicate window above.
  - A replayed run keeps the outputs of its earlier `SUCCEEDED` steps even if their config changed since.
  - Retry-After is not capped by `RETRY_MAX_DELAY`, a provider asking for an hour delays the run for an hour, and the next wait can be shorter than that one.

## Evidence

- [`engine/retry_db_test.go`](../../server/internal/engine/retry_db_test.go): with a fake Discord, 503 twice then 200 succeeds on attempt 3; 429 once succeeds on attempt 2; always 503 makes exactly `MaxAttempts` calls then `FAILED`; 400 and 404 make one call. The reaction before the failing one is called once in every case.
- [`engine/retry_test.go`](../../server/internal/engine/retry_test.go): `TestRetryDelaysGrow`: each wait is longer than the one before, until the cap, where it stays the same. Every delay stays between the maximum before it and its own, maximums double and stop at the cap, `Retry-After` wins.
- [`node/retry_test.go`](../../server/internal/node/retry_test.go): which statuses and errors are transient, both `Retry-After` formats.
- [`worker/worker_test.go`](../../server/internal/worker/worker_test.go) `TestRetryLaterRunsAgainWhenDue`: a run postponed twice is executed three times, never before its retry time. `TestExhaustedRunsAreDeadLettered`: exhausted → `DEAD`, permanent → `FAILED`. `TestSweepFailsRunsWhoseWorkerDied`: a run left `RUNNING` by a dead worker becomes `FAILED`.
- [`engine/replay_db_test.go`](../../server/internal/engine/replay_db_test.go) `TestReplayResumesAtTheFailedStep`: 4 reactions, reaction 2 dead-lettered, cause removed, replay → reaction 1 executed once in total and 2 to 4 `SUCCEEDED`. Replaying again answers 409, another user gets 404.

## Under the main alternative (sleep in the goroutine)

- No `retry_at` columns and no retry tick: the engine would loop around `reaction.Execute` with `time.Sleep`.
- A run would stay `RUNNING` during its waits, and `docker compose stop worker` would wait for them or cut them off.
- Throughput under a rate-limited provider would drop to zero once every consumer was sleeping.
