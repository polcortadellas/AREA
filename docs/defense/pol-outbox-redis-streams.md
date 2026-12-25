# Pol's decision: transactional outbox + Redis Streams

**In one sentence:** a run is saved in PostgreSQL first and announced in Redis second, so a worker or Redis can stop without losing work.

- **Record:** [ADR 0003](../adr/0003-workflow-engine-broker.md), extended by [ADR 0006](../adr/0006-retries.md) (retries and replay)
- **PRs:** [#81](https://github.com/polcortadellas/AREA/pull/81) queue and workers, [#87](https://github.com/polcortadellas/AREA/pull/87) scheduler, [#147](https://github.com/polcortadellas/AREA/pull/147) retries, [#148](https://github.com/polcortadellas/AREA/pull/148) dead letters and replay
- **Code:** [`api/trigger.go`](../../server/internal/api/trigger.go), [`queue/streams.go`](../../server/internal/queue/streams.go), [`worker/worker.go`](../../server/internal/worker/worker.go)

## 1. Need

A workflow calls services we do not control (Discord, GitHub, Gmail). They can take seconds or be down. ENG-ASYNC asks for three things:

1. The HTTP request answers before the work finishes.
2. A worker can stop and start again without losing queued runs.
3. A run is not executed twice.

## 2. Alternatives

| Option | For | Against |
|---|---|---|
| **Outbox + Redis Streams** (chosen) | Workers are woken at once. Acknowledgement and takeover of a dead consumer's messages are built in | Two systems to keep in step, one more container |
| **PostgreSQL queue with `SKIP LOCKED`** | One system, one transaction, no double write | We write redelivery ourselves or adopt a library (e.g. River). Workers poll the table |
| **Microservices** | Full isolation | Too much infrastructure for 4 people |

The full comparison is in [`ARCHITECTURE-v1.md`](../ARCHITECTURE-v1.md).

## 3. Decision

```
trigger ─► INSERT run (PENDING) ─► commit ─► XADD run id ─► worker claims it ─► executes ─► XACK
              PostgreSQL                       Redis          PostgreSQL
```

- **PostgreSQL holds the truth, Redis only carries the signal.** The stream contains run IDs and nothing else.
- **Commit first, publish second.** The other way round, a worker could receive a run that does not exist.
- **Atomic claim:** `UPDATE runs SET status = 'RUNNING' ... WHERE id = $1 AND status = 'PENDING'`. Only one worker gets the row, so a message delivered twice is dropped.
- **Recovery every 30 s:** a sweep publishes `PENDING` runs older than 30 s again, and `XAUTOCLAIM` takes over the messages of a dead consumer.

## 4. Evidence

### Automated tests (in CI, with real PostgreSQL and Redis)

| Claim | Test |
|---|---|
| Runs queued with no worker up are executed once, even if queued twice | [`TestWorkersRunEachQueuedRunExactlyOnce`](../../server/internal/worker/worker_test.go) |
| A run saved but never published is recovered | [`TestSweepEnqueuesStalePendingRuns`](../../server/internal/worker/worker_test.go) |
| The messages of a dead consumer are taken over | [`TestReclaimsMessagesOfADeadConsumer`](../../server/internal/worker/worker_test.go) |
| A run whose worker died is closed as `FAILED` | [`TestSweepFailsRunsWhoseWorkerDied`](../../server/internal/worker/worker_test.go) |
| A replay continues at the failed step | [`TestReplayResumesAtTheFailedStep`](../../server/internal/engine/replay_db_test.go) |

### Observed result (Compose stack, 2026-12-23)

Each run sends one e-mail to Mailpit, so the e-mails count the real side effects. One execution of each case, on one laptop.

| Case | Result |
|---|---|
| **A.** 20 runs, all healthy | Trigger answers 202 in 3 ms on average. A worker starts the run 1.7 ms after it is saved (median). 20 e-mails |
| **B.** Worker stopped, 20 runs, worker started | All 20 wait as `PENDING`, then finish about 1 s after the start. **20 e-mails: none lost, none repeated** |
| **C.** Redis stopped, 5 runs, Redis started | The API still answers 202, but in 1.7 s. The sweep recovers the 5 runs in 51 s. 5 e-mails |
| **D.** 300 runs, 2 workers killed with `SIGKILL` in the middle | 296 `SUCCEEDED`, 4 cut off and marked `FAILED`. After replaying those 4: 300 `SUCCEEDED`, but **302 e-mails** |

Case D used `RUN_TIMEOUT=20s` so as not to wait for the default 5 minutes.

## 5. Trade-offs

- **External effects can repeat.** Case D shows it: the 4 cut-off runs had sent their e-mail, but 2 of them died before saving that step. The replay skipped the saved ones and sent the other 2 again. A run is claimed once, but an e-mail is *at least once*, because SMTP, Discord and GitHub take no idempotency key.
- **Recovery is slow, the normal path is not.** After a Redis outage, runs wait for the next sweep.
- **A Redis outage slows the trigger** from 3 ms to 1.7 s, because the API tries to publish before it answers.
- **A long outage leaves duplicate messages.** The sweep publishes every old `PENDING` run on each pass, and the claim drops the extras.
- **One more container** to run, secure and check in `/healthz`.

## 6. "What if you had chosen the rejected option?"

With a PostgreSQL queue, the workers would run `SELECT ... FOR UPDATE SKIP LOCKED` on the `runs` table.

- **Better:** case C would not exist. No Redis, no double write, no sweep for unpublished runs, and the trigger would stay fast.
- **Worse:** we would write the redelivery that `XAUTOCLAIM` gives us. Workers would poll, so a run would wait up to one polling interval instead of about 2 ms, unless we added `LISTEN/NOTIFY`.
- **The same:** case D. The repeated e-mail comes from the external service, not from the queue.

**Would it have worked?** Yes. At our volume PostgreSQL is enough, and ADR 0003 keeps it as the fallback. We chose Redis Streams because acknowledgement and takeover come built in, and because the team wanted to operate a real broker. Moving would be contained: the run already lives in PostgreSQL, so only `queue/`, the worker's read loop and its recovery would change.

## 7. Show it live (2 minutes)

With the stack running and a saved workflow:

1. `docker compose stop worker`
2. Trigger the workflow three times with **Run now**. The history shows three `PENDING` runs.
3. `docker compose start worker`
4. The three runs become `SUCCEEDED`, with one message each.
