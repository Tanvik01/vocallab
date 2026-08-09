DROP INDEX IF EXISTS uq_workflow_runs_idempotency;
ALTER TABLE workflow_runs DROP COLUMN IF EXISTS idempotency_key;
