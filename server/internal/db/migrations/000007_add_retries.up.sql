-- retry_at: a run waiting for its next attempt, re-enqueued by the worker when due.
ALTER TABLE runs ADD COLUMN retry_at timestamptz;
ALTER TABLE run_steps ADD COLUMN next_retry_at timestamptz;

CREATE INDEX runs_retry_at_idx ON runs (retry_at) WHERE retry_at IS NOT NULL;
