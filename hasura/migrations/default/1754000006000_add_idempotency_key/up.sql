-- Add idempotency_key to workflow_runs
ALTER TABLE workflow_runs ADD COLUMN idempotency_key TEXT;

-- Enforce uniqueness of idempotency_key per organization
-- Nulls are distinct in Postgres, so runs without an idempotency key can still be inserted.
CREATE UNIQUE INDEX uq_workflow_runs_idempotency 
ON workflow_runs (org_id, idempotency_key);
