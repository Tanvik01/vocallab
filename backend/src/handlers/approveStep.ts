import { Request, Response } from 'express';
import { getClient } from '../db';
import { executeWorkflow } from '../engine';
import { z } from 'zod';

const BodySchema = z.object({
  action: z.object({ name: z.string() }),
  input: z.object({
    step_run_id: z.string().uuid()
  }),
  session_variables: z.record(z.string()).nullable().optional()
});

export const approveStepHandler = async (req: Request, res: Response) => {
  try {
    const parsed = BodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: 'Invalid input', errors: parsed.error.format() });
    }

    const { step_run_id } = parsed.data.input;
    const userId = parsed.data.session_variables?.['x-hasura-user-id'];

    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized: missing user id' });
    }

    const client = await getClient();
    try {
      await client.query('BEGIN');

      // 1. Load the step run, workflow run, workflow, and verify membership
      // WHY this can't live in a Hasura permission:
      // We are mutating `step_runs`, but we also need to synchronously mutate `workflow_runs`
      // and immediately fire the background async executor loop to resume execution.
      // Additionally, we need to ensure the gate is actually waiting for approval and 
      // atomically lock the row so two people don't approve it at the exact same millisecond.
      const stepRes = await client.query(`
        SELECT sr.id as step_run_id, sr.status as step_status, sr.workflow_run_id,
               wr.status as run_status,
               ws.position,
               w.org_id,
               om.role
        FROM step_runs sr
        JOIN workflow_runs wr ON sr.workflow_run_id = wr.id
        JOIN workflow_steps ws ON sr.step_id = ws.id
        JOIN workflows w ON wr.workflow_id = w.id
        LEFT JOIN org_members om ON om.org_id = w.org_id AND om.user_id = $2
        WHERE sr.id = $1
        FOR UPDATE OF sr
      `, [step_run_id, userId]);

      if (stepRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'Step run not found or inaccessible' });
      }

      const step = stepRes.rows[0];

      if (step.role !== 'owner' && step.role !== 'editor') {
        await client.query('ROLLBACK');
        return res.status(403).json({ message: 'Permission denied: must be owner or editor in this org to approve' });
      }

      if (step.step_status !== 'awaiting_approval' || step.run_status !== 'paused') {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'Step is not awaiting approval' });
      }

      // 2. Mark Approved and resume
      await client.query(`
        UPDATE step_runs 
        SET status = 'completed', 
            approved_by = $2, 
            approved_at = now()
        WHERE id = $1
      `, [step_run_id, userId]);

      await client.query(`
        UPDATE workflow_runs 
        SET status = 'running' 
        WHERE id = $1
      `, [step.workflow_run_id]);

      await client.query('COMMIT');

      // 3. Resume Engine (from the NEXT step)
      executeWorkflow(step.workflow_run_id, step.position + 1).catch(err => {
        console.error(`Fatal background engine error after approval for run ${step.workflow_run_id}:`, err);
      });

      return res.json({
        workflow_run_id: step.workflow_run_id,
        status: 'running'
      });

    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

  } catch (error: any) {
    console.error('approveStep error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};
