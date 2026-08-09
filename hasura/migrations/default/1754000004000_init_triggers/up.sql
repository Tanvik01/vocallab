-- ─── updated_at triggers ──────────────────────────────────────────────────────
-- Fire BEFORE UPDATE on every table. Using one shared function avoids
-- drift if the timestamp logic ever needs to change (e.g., timezone handling).

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TRIGGER trg_workflows_updated_at
  BEFORE UPDATE ON workflows
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TRIGGER trg_workflow_steps_updated_at
  BEFORE UPDATE ON workflow_steps
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TRIGGER trg_workflow_triggers_updated_at
  BEFORE UPDATE ON workflow_triggers
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TRIGGER trg_workflow_runs_updated_at
  BEFORE UPDATE ON workflow_runs
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TRIGGER trg_step_runs_updated_at
  BEFORE UPDATE ON step_runs
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();


-- ─── quota reset trigger ──────────────────────────────────────────────────────
-- WHY BEFORE UPDATE: fires before the Action handler's quota increment lands,
-- so the handler always reads a counter that belongs to the current billing
-- period. A BEFORE INSERT would not help here because quota is only updated
-- via UPDATE (the Action handler does SELECT … FOR UPDATE → UPDATE).
CREATE TRIGGER trg_organizations_reset_quota
  BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION fn_organizations_reset_quota();


-- ─── org_id derivation trigger ───────────────────────────────────────────────
-- WHY BEFORE INSERT only (not UPDATE): org_id must never change after a run
-- is created — if the workflow is re-parented (unsupported today), runs must
-- stay in their original org for billing and audit continuity.
CREATE TRIGGER trg_workflow_runs_populate_org_id
  BEFORE INSERT ON workflow_runs
  FOR EACH ROW EXECUTE FUNCTION fn_workflow_runs_populate_org_id();
