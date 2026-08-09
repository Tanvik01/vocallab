-- ─────────────────────────────────────────────────────────────────────────────
-- organizations
-- Root of the tenant hierarchy. Every other table reaches org_id in ≤ 2 hops.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE organizations (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT        NOT NULL,

  -- quota_limit: ceiling for workflow runs per period; 0 = blocked.
  quota_limit         INTEGER     NOT NULL DEFAULT 1000
                                  CHECK (quota_limit >= 0),

  -- quota_used: incremented by the triggerWorkflowRun Action handler inside a
  -- SELECT … FOR UPDATE transaction to prevent TOCTOU races. Reset lazily by
  -- fn_organizations_reset_quota on any UPDATE to this row.
  quota_used          INTEGER     NOT NULL DEFAULT 0
                                  CHECK (quota_used >= 0),

  quota_period_start  TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', now()),

  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- org_members
-- ─────────────────────────────────────────────────────────────────────────────
-- user_id is a UUID soft-reference to auth.users (managed by Hasura Auth in
-- the 'auth' schema). A hard FK is omitted to avoid coupling this migration
-- to Hasura Auth's internal schema. The relationship is tracked in Hasura
-- metadata and enforced at the application/Action handler layer.
CREATE TABLE org_members (
  id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID            NOT NULL,
  org_id      UUID            NOT NULL REFERENCES organizations(id)
                                        ON DELETE CASCADE,
  role        org_member_role NOT NULL DEFAULT 'viewer',
  created_at  TIMESTAMPTZ     NOT NULL DEFAULT now(),

  -- One membership row per user per org. Without this constraint an editor
  -- could be inserted twice with different roles, making permission checks
  -- non-deterministic at the application layer.
  CONSTRAINT uq_org_members_user_org UNIQUE (user_id, org_id)
);

-- user_id index: Hasura permission root check —
-- "does X-Hasura-User-Id appear in org_members for this org?"
CREATE INDEX idx_org_members_user_id ON org_members (user_id);
CREATE INDEX idx_org_members_org_id  ON org_members (org_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- workflows
-- Directly carries org_id (1-hop from org). Child tables (steps, triggers,
-- runs) reach org_id in 2 hops through this table or through workflow_runs.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE workflows (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID        NOT NULL REFERENCES organizations(id)
                                    ON DELETE CASCADE,
  name        TEXT        NOT NULL,
  -- Soft-reference to auth.users — see org_members note above.
  created_by  UUID        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Primary Hasura row-permission filter for workflow access:
-- "workflows WHERE org_id IN (user's orgs)"
CREATE INDEX idx_workflows_org_id     ON workflows (org_id);
CREATE INDEX idx_workflows_created_by ON workflows (created_by);

-- ─────────────────────────────────────────────────────────────────────────────
-- workflow_steps
-- org_id reachable: workflow_steps.workflow_id → workflows.org_id  (2 hops)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE workflow_steps (
  id          UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID               NOT NULL REFERENCES workflows(id)
                                           ON DELETE CASCADE,

  -- position: zero-based execution order; enforced unique within a workflow
  -- so the engine has an unambiguous total ordering without a secondary sort.
  position    INTEGER            NOT NULL CHECK (position >= 0),

  type        workflow_step_type NOT NULL,

  -- config: step-specific parameters (model name, URL, cron expression, etc.)
  -- Kept as JSONB rather than typed columns to avoid schema churn as new step
  -- types are added. Validated at the Action handler layer, not here.
  config      JSONB              NOT NULL DEFAULT '{}',

  created_at  TIMESTAMPTZ        NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ        NOT NULL DEFAULT now(),

  CONSTRAINT uq_workflow_steps_position UNIQUE (workflow_id, position)
);

CREATE INDEX idx_workflow_steps_workflow_id ON workflow_steps (workflow_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- workflow_triggers
-- org_id reachable: workflow_triggers.workflow_id → workflows.org_id  (2 hops)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE workflow_triggers (
  id          UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID                  NOT NULL REFERENCES workflows(id)
                                             ON DELETE CASCADE,
  type        workflow_trigger_type NOT NULL,

  -- config carries type-specific data:
  --   manual:     {} (no extra config needed)
  --   webhook:    { "secret_env": "ENV_VAR_NAME", "path": "/webhooks/…" }
  --   scheduled:  { "cron": "0 9 * * 1-5", "timezone": "UTC" }
  --   db_event:   { "table": "schema.table", "op": ["INSERT","UPDATE"] }
  config      JSONB                 NOT NULL DEFAULT '{}',

  created_at  TIMESTAMPTZ           NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ           NOT NULL DEFAULT now()
);

CREATE INDEX idx_workflow_triggers_workflow_id ON workflow_triggers (workflow_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- workflow_runs
-- ─────────────────────────────────────────────────────────────────────────────
-- org_id is denormalized here (1-hop from org) so that:
--   (a) step_runs can scope to org in 2 hops instead of 3, and
--   (b) org_monthly_usage VIEW can join workflow_runs directly without a
--       pass through the workflows table.
-- The value is always set by trg_workflow_runs_populate_org_id; the
-- NOT NULL constraint is satisfied by the trigger before Postgres writes the row.
CREATE TABLE workflow_runs (
  id           UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id  UUID                NOT NULL REFERENCES workflows(id)
                                            -- RESTRICT: keeps historical run data
                                            -- when a workflow is soft-deleted.
                                            ON DELETE RESTRICT,

  -- Denormalized; derived from workflows.org_id by trigger on INSERT.
  -- RESTRICT prevents orphaning run rows if an org is deleted; use a
  -- separate soft-delete / archive strategy for org offboarding.
  org_id       UUID                NOT NULL REFERENCES organizations(id)
                                            ON DELETE RESTRICT,

  status       workflow_run_status NOT NULL DEFAULT 'pending',
  started_at   TIMESTAMPTZ         NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,

  -- NULL for automated triggers (scheduled, db_event) — not a user action.
  triggered_by UUID,

  created_at   TIMESTAMPTZ         NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ         NOT NULL DEFAULT now()
);

-- org_id index is the primary Hasura row-permission filter for workflow_runs
-- and doubles as the leading key for the quota view join.
CREATE INDEX idx_workflow_runs_org_id      ON workflow_runs (org_id);
CREATE INDEX idx_workflow_runs_workflow_id  ON workflow_runs (workflow_id);
CREATE INDEX idx_workflow_runs_status       ON workflow_runs (status);
CREATE INDEX idx_workflow_runs_triggered_by ON workflow_runs (triggered_by);

-- Composite index for org_monthly_usage VIEW:
-- WHERE org_id = $1 AND started_at >= $2 AND started_at < $3
-- Without this, the view degrades to a full workflow_runs scan per org.
CREATE INDEX idx_workflow_runs_org_started
  ON workflow_runs (org_id, started_at);

-- ─────────────────────────────────────────────────────────────────────────────
-- step_runs
-- org_id reachable: step_runs.workflow_run_id → workflow_runs.org_id  (2 hops)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE step_runs (
  id               UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id  UUID            NOT NULL REFERENCES workflow_runs(id)
                                            ON DELETE CASCADE,
  step_id          UUID            NOT NULL REFERENCES workflow_steps(id)
                                            -- RESTRICT: preserve audit log even
                                            -- if a step definition is removed.
                                            ON DELETE RESTRICT,

  status           step_run_status NOT NULL DEFAULT 'pending',

  -- input/output are nullable: a pending step has neither yet.
  -- Storing as JSONB (not text) so the frontend can render structured results
  -- without a JSON.parse step and so Postgres can index specific keys later.
  input            JSONB,
  output           JSONB,

  -- error: text not JSONB because stack traces and LLM error messages are
  -- unstructured strings; forcing them into JSONB would lose fidelity.
  error            TEXT,

  -- attempt_count: starts at 1 on first execution, incremented by the Action
  -- handler on each retry. The Action handler owns the retry/backoff logic;
  -- Postgres only stores the count.
  attempt_count    INTEGER         NOT NULL DEFAULT 0
                                   CHECK (attempt_count >= 0),

  -- approved_by / approved_at: populated only for approval_gate steps.
  -- Soft-reference to auth.users — see org_members note above.
  -- Both columns must be set together (enforced by check constraint below).
  approved_by      UUID,
  approved_at      TIMESTAMPTZ,

  created_at       TIMESTAMPTZ     NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ     NOT NULL DEFAULT now(),

  -- One step_run row per (run, step). Retries update this row rather than
  -- insert new ones; attempt_count provides the retry count.
  -- If full per-attempt audit history is later required, drop this constraint
  -- and use (workflow_run_id, step_id, attempt_count) as the key instead.
  CONSTRAINT uq_step_runs_run_step UNIQUE (workflow_run_id, step_id),

  -- Approval fields must be set atomically to prevent a half-approved state
  -- where approved_by is set but approved_at is null (or vice versa), which
  -- would make "has this step been approved?" queries ambiguous.
  CONSTRAINT chk_step_runs_approval_fields
    CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);

CREATE INDEX idx_step_runs_workflow_run_id ON step_runs (workflow_run_id);
CREATE INDEX idx_step_runs_step_id         ON step_runs (step_id);
CREATE INDEX idx_step_runs_status          ON step_runs (status);
-- approved_by index: powers "show me all steps pending my approval"
-- across all runs the user has access to.
CREATE INDEX idx_step_runs_approved_by     ON step_runs (approved_by);
