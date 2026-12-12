-- Set on every claim, so the sweep can fail a run whose worker died while RUNNING.
ALTER TABLE runs ADD COLUMN claimed_at timestamptz;
