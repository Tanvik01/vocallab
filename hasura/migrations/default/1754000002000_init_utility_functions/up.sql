-- ─────────────────────────────────────────────────────────────────────────────
-- fn_set_updated_at
-- Applied to every table that exposes an updated_at column.
-- Using a shared function rather than inline SQL keeps rollback clean and
-- ensures identical behavior across all tables.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- fn_workflow_runs_populate_org_id
--
-- WHY this exists: workflow_runs.org_id is denormalized so that step_runs can
-- reach org_id in two hops (step_runs → workflow_runs → org_id) instead of
-- three (step_runs → workflow_runs → workflows → org_id). Without this,
-- Hasura's row-permission filter on step_runs would require a nested _exists
-- across two relationships, which degrades to a correlated subquery at scale.
--
-- WHY we derive it in a trigger, not in application code: any INSERT path
-- (direct SQL, Hasura mutation, Action handler) is covered automatically.
-- A hostile caller that sends a mismatched org_id is rejected with an
-- exception rather than silently overwritten, surfacing bugs early.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_workflow_runs_populate_org_id()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_org_id UUID;
BEGIN
  SELECT org_id INTO v_org_id
  FROM   workflows
  WHERE  id = NEW.workflow_id;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION
      'workflow_runs: workflow % does not exist or has no org_id', NEW.workflow_id;
  END IF;

  -- Reject a caller-supplied org_id that disagrees with the workflow's org.
  -- Silently overwriting would mask an application bug and could allow
  -- cross-org data leakage if permissions were ever misconfigured.
  IF NEW.org_id IS NOT NULL AND NEW.org_id <> v_org_id THEN
    RAISE EXCEPTION
      'workflow_runs: supplied org_id % does not match workflow org_id %',
      NEW.org_id, v_org_id;
  END IF;

  NEW.org_id := v_org_id;
  RETURN NEW;
END;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- fn_organizations_reset_quota
--
-- WHY lazy reset instead of a cron job: a cron job that misses a window (due
-- to downtime or deployment) leaves stale quota_used values that block
-- legitimate runs for the new period. Resetting on-write guarantees the
-- counter is fresh before any quota check reads it, at the cost of one extra
-- comparison per organizations UPDATE — negligible.
--
-- WHY date_trunc('month') rather than comparing quota_period_start + 30 days:
-- billing periods align to calendar months, so comparing truncated values is
-- unambiguous. A 30-day rolling window would need a different approach.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_organizations_reset_quota()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF date_trunc('month', now()) > date_trunc('month', OLD.quota_period_start) THEN
    NEW.quota_used         := 0;
    NEW.quota_period_start := date_trunc('month', now());
  END IF;
  RETURN NEW;
END;
$$;
