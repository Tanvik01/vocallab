-- ─────────────────────────────────────────────────────────────────────────────
-- SEED DATA — development / testing only. DO NOT apply to production.
--
-- Pre-requisite (Hasura Auth setup): The user_id values below must correspond
-- to rows in auth.users before foreign-key-aware queries work. Create them via:
--   POST /auth/signup  (Hasura Auth admin API)
-- or insert directly into auth.users with matching IDs in a dev environment.
--
-- Cross-org isolation test: any query that returns data for Org A (Acme Corp)
-- must NOT return data for Org B (Globex Inc) when authenticated as an
-- Acme member, and vice versa. The seed provides deterministic IDs for both.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Organizations ─────────────────────────────────────────────────────────────
INSERT INTO organizations (id, name, quota_limit, quota_used, quota_period_start)
VALUES
  (
    '00000000-0000-0000-0000-000000000001',
    'Acme Corp',
    500,    -- quota_limit
    42,     -- quota_used: pre-seeded so the quota bar is non-trivially populated
    date_trunc('month', now())
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    'Globex Inc',
    200,
    15,
    date_trunc('month', now())
  );


-- ── Org A members (Acme Corp) ─────────────────────────────────────────────────
-- user IDs: 0000…0001-0000-0000-000N  (N = 1 owner, 2 editor, 3 viewer)
INSERT INTO org_members (id, user_id, org_id, role)
VALUES
  (
    '00000000-0000-0001-0001-000000000001',
    '00000000-0000-0001-0000-000000000001',   -- acme-owner
    '00000000-0000-0000-0000-000000000001',
    'owner'
  ),
  (
    '00000000-0000-0001-0001-000000000002',
    '00000000-0000-0001-0000-000000000002',   -- acme-editor
    '00000000-0000-0000-0000-000000000001',
    'editor'
  ),
  (
    '00000000-0000-0001-0001-000000000003',
    '00000000-0000-0001-0000-000000000003',   -- acme-viewer
    '00000000-0000-0000-0000-000000000001',
    'viewer'
  );


-- ── Org B members (Globex Inc) ────────────────────────────────────────────────
-- user IDs: 0000…0002-0000-0000-000N  (N = 1 owner, 2 editor, 3 viewer)
INSERT INTO org_members (id, user_id, org_id, role)
VALUES
  (
    '00000000-0000-0002-0001-000000000001',
    '00000000-0000-0002-0000-000000000001',   -- globex-owner
    '00000000-0000-0000-0000-000000000002',
    'owner'
  ),
  (
    '00000000-0000-0002-0001-000000000002',
    '00000000-0000-0002-0000-000000000002',   -- globex-editor
    '00000000-0000-0000-0000-000000000002',
    'editor'
  ),
  (
    '00000000-0000-0002-0001-000000000003',
    '00000000-0000-0002-0000-000000000003',   -- globex-viewer
    '00000000-0000-0000-0000-000000000002',
    'viewer'
  );


-- ── Org A workflow: full step-type coverage ───────────────────────────────────
-- Covers all six step types so every step executor can be tested with real data.
INSERT INTO workflows (id, org_id, name, created_by)
VALUES (
  '00000000-0000-0003-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  'Acme Lead Enrichment Pipeline',
  '00000000-0000-0001-0000-000000000001'   -- acme-owner
);

INSERT INTO workflow_steps (id, workflow_id, position, type, config)
VALUES
  (
    '00000000-0000-0003-0001-000000000001',
    '00000000-0000-0003-0000-000000000001',
    0, 'llm_call',
    '{"model":"gpt-4o","prompt_template":"Summarize lead: {{input.lead_name}}","temperature":0.2}'
  ),
  (
    '00000000-0000-0003-0001-000000000002',
    '00000000-0000-0003-0000-000000000001',
    1, 'conditional_branch',
    '{"condition":"{{steps[0].output.score}} > 0.8","true_step_position":2,"false_step_position":null}'
  ),
  (
    '00000000-0000-0003-0001-000000000003',
    '00000000-0000-0003-0000-000000000001',
    2, 'approval_gate',
    '{"approver_role":"owner","timeout_hours":24,"escalation_channel":"slack"}'
  ),
  (
    '00000000-0000-0003-0001-000000000004',
    '00000000-0000-0003-0000-000000000001',
    3, 'http_request',
    '{"url":"https://crm.acme.internal/leads","method":"POST","timeout_ms":10000,"retry_max":3}'
  ),
  (
    '00000000-0000-0003-0001-000000000005',
    '00000000-0000-0003-0000-000000000001',
    4, 'db_write',
    '{"table":"public.leads","operation":"upsert","conflict_columns":["email"]}'
  ),
  (
    '00000000-0000-0003-0001-000000000006',
    '00000000-0000-0003-0000-000000000001',
    5, 'notify',
    '{"channel":"email","template":"lead_enriched","recipients":["{{workflow.created_by}}"]}'
  );

INSERT INTO workflow_triggers (id, workflow_id, type, config)
VALUES
  (
    '00000000-0000-0004-0000-000000000001',
    '00000000-0000-0003-0000-000000000001',
    'manual',
    '{}'
  ),
  (
    '00000000-0000-0004-0000-000000000002',
    '00000000-0000-0003-0000-000000000001',
    'webhook',
    '{"secret_env":"ACME_WEBHOOK_SECRET","path":"/webhooks/acme/leads","method":"POST"}'
  );


-- ── Org B workflow: minimal, for cross-org isolation tests ────────────────────
INSERT INTO workflows (id, org_id, name, created_by)
VALUES (
  '00000000-0000-0003-0000-000000000002',
  '00000000-0000-0000-0000-000000000002',
  'Globex Nightly Report',
  '00000000-0000-0002-0000-000000000001'   -- globex-owner
);

INSERT INTO workflow_steps (id, workflow_id, position, type, config)
VALUES
  (
    '00000000-0000-0003-0001-000000000007',
    '00000000-0000-0003-0000-000000000002',
    0, 'db_write',
    '{"table":"public.reports","operation":"insert"}'
  ),
  (
    '00000000-0000-0003-0001-000000000008',
    '00000000-0000-0003-0000-000000000002',
    1, 'notify',
    '{"channel":"slack","template":"nightly_report","webhook_env":"GLOBEX_SLACK_WEBHOOK"}'
  );

INSERT INTO workflow_triggers (id, workflow_id, type, config)
VALUES (
  '00000000-0000-0004-0000-000000000003',
  '00000000-0000-0003-0000-000000000002',
  'scheduled',
  '{"cron":"0 2 * * *","timezone":"UTC"}'
);


-- ── One completed run for Org A (populates quota view and step_runs) ──────────
-- org_id is provided and matches the workflow's org — the trigger will validate
-- and accept it. Passing it explicitly here acts as a regression test for the
-- trigger's mismatch-detection branch.
INSERT INTO workflow_runs (
  id, workflow_id, org_id, status,
  started_at, finished_at, triggered_by
)
VALUES (
  '00000000-0000-0005-0000-000000000001',
  '00000000-0000-0003-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',   -- matches workflow org: trigger will accept
  'completed',
  now() - INTERVAL '2 hours',
  now() - INTERVAL '1 hour 50 minutes',
  '00000000-0000-0001-0000-000000000001'    -- triggered by acme-owner
);

-- One completed step_run for the llm_call step (position 0)
INSERT INTO step_runs (
  id, workflow_run_id, step_id, status,
  input, output, attempt_count
)
VALUES (
  '00000000-0000-0006-0000-000000000001',
  '00000000-0000-0005-0000-000000000001',
  '00000000-0000-0003-0001-000000000001',   -- llm_call step
  'completed',
  '{"lead_name":"Jane Smith","email":"jane@example.com"}',
  '{"score":0.92,"summary":"High-value enterprise lead; strong purchase intent."}',
  1   -- first attempt succeeded
);
