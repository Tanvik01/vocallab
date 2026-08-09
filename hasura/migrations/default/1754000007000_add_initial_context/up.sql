-- Add initial_context to workflow_runs to persist the trigger payload (e.g. DB Event row)
ALTER TABLE workflow_runs ADD COLUMN initial_context JSONB;
