import { getClient } from '../db';
import { executeWorkflow } from '../engine';

/**
 * Core internal function to start a workflow run.
 * Extracted so that Hasura Actions, Webhooks, Cron Triggers, and DB Event Triggers
 * all flow through the exact same logic and quota checks.
 */
export async function startWorkflow(
  workflowId: string, 
  userId: string | null, 
  idempotencyKey?: string,
  initialContext?: any
): Promise<{ runId?: string, status: string, error?: string, code: number }> {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // 1. Verify workflow and get org details (Lock for quota check)
    // If triggered by a system event (cron/db_event), userId might be null, so we skip role check
    // but still lock the org row.
    const wfRes = await client.query(`
      SELECT w.org_id, w.name, o.quota_limit, o.quota_used
      FROM workflows w
      JOIN organizations o ON w.org_id = o.id
      WHERE w.id = $1
      FOR UPDATE OF o
    `, [workflowId]);

    if (wfRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { status: 'error', error: 'Workflow not found', code: 404 };
    }

    const { org_id, quota_limit, quota_used } = wfRes.rows[0];

    // If a user triggered this manually, verify they are owner/editor
    if (userId) {
      const roleRes = await client.query(`
        SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2
      `, [org_id, userId]);
      
      const role = roleRes.rows[0]?.role;
      if (role !== 'owner' && role !== 'editor') {
        await client.query('ROLLBACK');
        return { status: 'error', error: 'Permission denied', code: 403 };
      }
    }

    // 2. Check and Increment Quota atomically
    if (quota_limit > 0 && quota_used >= quota_limit) {
      await client.query('ROLLBACK');
      return { status: 'error', error: 'QuotaExhaustedError', code: 402 };
    }

    // 3. Idempotency Check
    if (idempotencyKey) {
      const existingRes = await client.query(`
        SELECT id, status FROM workflow_runs 
        WHERE org_id = $1 AND idempotency_key = $2
      `, [org_id, idempotencyKey]);
      
      if (existingRes.rows.length > 0) {
         await client.query('ROLLBACK');
         return { runId: existingRes.rows[0].id, status: existingRes.rows[0].status, code: 200 };
      }
    }

    // Increment quota AT START to reserve the run
    await client.query(`UPDATE organizations SET quota_used = quota_used + 1 WHERE id = $1`, [org_id]);

    // 4. Insert Workflow Run
    const runRes = await client.query(`
      INSERT INTO workflow_runs (workflow_id, triggered_by, status, idempotency_key, initial_context)
      VALUES ($1, $2, 'running', $3, $4)
      RETURNING id
    `, [workflowId, userId || null, idempotencyKey || null, initialContext ? JSON.stringify(initialContext) : null]);

    const workflowRunId = runRes.rows[0].id;
    
    await client.query('COMMIT');

    // 5. Kick off execution asynchronously
    executeWorkflow(workflowRunId, 0).catch(err => {
      console.error(`Fatal background engine error for run ${workflowRunId}:`, err);
    });

    return { runId: workflowRunId, status: 'running', code: 200 };

  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
