DROP TRIGGER IF EXISTS trg_workflow_runs_populate_org_id ON workflow_runs;
DROP TRIGGER IF EXISTS trg_organizations_reset_quota     ON organizations;
DROP TRIGGER IF EXISTS trg_step_runs_updated_at          ON step_runs;
DROP TRIGGER IF EXISTS trg_workflow_runs_updated_at      ON workflow_runs;
DROP TRIGGER IF EXISTS trg_workflow_triggers_updated_at  ON workflow_triggers;
DROP TRIGGER IF EXISTS trg_workflow_steps_updated_at     ON workflow_steps;
DROP TRIGGER IF EXISTS trg_workflows_updated_at          ON workflows;
DROP TRIGGER IF EXISTS trg_organizations_updated_at      ON organizations;
