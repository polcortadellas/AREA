DROP INDEX runs_retry_at_idx;
ALTER TABLE run_steps DROP COLUMN next_retry_at;
ALTER TABLE runs DROP COLUMN retry_at;
