-- ─────────────────────────────────────────────────────────────────────────────
-- org_monthly_usage VIEW
--
-- WHY two quota numbers instead of one:
--   quota_used       — the fast O(1) counter used by the Action handler's
--                      quota check and by the UI's quota bar. Updated by the
--                      triggerWorkflowRun handler inside a transaction.
--   live_run_count   — a live aggregate from workflow_runs for the current
--                      period. Operations can compare this to quota_used to
--                      detect counter drift without a separate audit query.
--
-- WHY a VIEW instead of a materialized view:
--   Quota checks happen on every triggerWorkflowRun call. A materialized view
--   would be stale between refreshes. A plain view is always current and the
--   (org_id, started_at) composite index on workflow_runs keeps the aggregate
--   fast even at millions of rows.
--
-- WHY LEFT JOIN rather than INNER JOIN:
--   An org with zero runs this period must still appear in the view so the
--   frontend can render "0 / 1000 used" rather than no row at all.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE VIEW org_monthly_usage AS
SELECT
  o.id                                                        AS org_id,
  o.name                                                      AS org_name,
  o.quota_limit,
  o.quota_used,
  o.quota_period_start,
  o.quota_period_start + INTERVAL '1 month'                   AS quota_period_end,
  GREATEST(0, o.quota_limit - o.quota_used)                   AS quota_remaining,
  CASE
    WHEN o.quota_limit > 0
      THEN ROUND((o.quota_used::NUMERIC / o.quota_limit) * 100, 2)
    ELSE 0::NUMERIC
  END                                                         AS usage_pct,
  COUNT(wr.id)                                                AS live_run_count
FROM organizations o
LEFT JOIN workflow_runs wr
  ON  wr.org_id      = o.id
  AND wr.started_at >= o.quota_period_start
  AND wr.started_at  < o.quota_period_start + INTERVAL '1 month'
GROUP BY
  o.id,
  o.name,
  o.quota_limit,
  o.quota_used,
  o.quota_period_start;
