-- Role governs what a member can do within an organization.
-- owner: full CRUD on workflows, members, billing
-- editor: CRUD on workflows and workflow runs; cannot manage members
-- viewer: read-only across all org resources
CREATE TYPE org_member_role AS ENUM ('owner', 'editor', 'viewer');

-- Maps to the six executor strategies in the workflow engine.
-- The type drives which Action handler / event trigger processes the step.
CREATE TYPE workflow_step_type AS ENUM (
  'llm_call',
  'http_request',
  'db_write',
  'notify',
  'conditional_branch',
  'approval_gate'
);

-- Maps to how a workflow run is initiated.
-- Determines which Hasura Event Trigger or schedule fires the workflow.
CREATE TYPE workflow_trigger_type AS ENUM (
  'manual',
  'webhook',
  'scheduled',
  'db_event'
);

-- Run-level status.
-- 'paused' is set when any step hits an approval_gate and waits for a human;
-- the workflow engine must not advance steps while a run is paused.
CREATE TYPE workflow_run_status AS ENUM (
  'pending',
  'running',
  'paused',
  'completed',
  'failed'
);

-- Step-level status.
-- 'awaiting_approval' is specific to approval_gate steps — the step has
-- reached the gate but no approver has acted yet.
-- 'skipped' is used when a conditional_branch bypasses a step.
CREATE TYPE step_run_status AS ENUM (
  'pending',
  'running',
  'paused',
  'completed',
  'failed',
  'skipped',
  'awaiting_approval'
);
