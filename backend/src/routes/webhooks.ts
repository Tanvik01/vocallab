import { Request, Response, Router } from 'express';
import { startWorkflow } from '../core/startWorkflow';
import { getClient } from '../db';
import * as crypto from 'crypto';
import { executeWorkflow } from '../engine';

export const webhookRouter = Router();

// 1. External Webhook (e.g. Stripe, GitHub)
webhookRouter.post('/webhook/:workflow_id', async (req: Request, res: Response) => {
  const { workflow_id } = req.params;
  const payload = req.body;
  const providedSecret = req.headers['x-webhook-secret'];
  const idempotencyKey = req.headers['x-idempotency-key'] as string | undefined;
  
  const client = await getClient();
  try {
     // Validate Webhook Secret
     const triggerRes = await client.query(`
       SELECT config->>'secret' as secret 
       FROM workflow_triggers 
       WHERE workflow_id = $1 AND type = 'webhook'
     `, [workflow_id]);
     
     if (triggerRes.rows.length === 0) {
       return res.status(404).json({ message: 'No webhook trigger configured for this workflow' });
     }
     
     const expectedSecret = triggerRes.rows[0].secret;
     
     if (expectedSecret) {
       if (!providedSecret || typeof providedSecret !== 'string') {
         return res.status(401).json({ message: 'Unauthorized: Missing or invalid webhook secret' });
       }
       
       const providedBuffer = Buffer.from(providedSecret);
       const expectedBuffer = Buffer.from(expectedSecret);
       
       if (providedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(providedBuffer, expectedBuffer)) {
         return res.status(401).json({ message: 'Unauthorized: Invalid webhook secret' });
       }
     }
  } finally {
     client.release();
  }

  const result = await startWorkflow(workflow_id, null, idempotencyKey, { webhook: payload });
  if (result.error) return res.status(result.code).json({ message: result.error });
  return res.json({ run_id: result.runId });
});

// 2. Hasura Cron Trigger
webhookRouter.post('/events/cron', async (req: Request, res: Response) => {
  const payload = req.body;
  const workflow_id = payload.payload?.workflow_id;
  
  if (!workflow_id) return res.status(400).json({ message: 'Missing workflow_id in cron payload' });

  // Pass Hasura's event ID as the idempotency key to prevent double-runs on cron retries
  const result = await startWorkflow(workflow_id, null, payload.id, { cron: payload.scheduled_time });
  if (result.error) return res.status(result.code).json({ message: result.error });
  return res.json({ run_id: result.runId });
});

// 3. Database Event Trigger
webhookRouter.post('/events/db', async (req: Request, res: Response) => {
  const payload = req.body;
  const org_id = payload.event.data.new?.org_id; 
  
  const client = await getClient();
  try {
     const triggerRes = await client.query(`
       SELECT wt.workflow_id 
       FROM workflow_triggers wt
       JOIN workflows w ON wt.workflow_id = w.id
       WHERE wt.type = 'db_event' 
       AND wt.config->>'table' = $1
       AND w.org_id = $2
     `, [payload.table.schema + '.' + payload.table.name, org_id]);

     for (const row of triggerRes.rows) {
        // Pass Hasura's event ID as the idempotency key
        await startWorkflow(row.workflow_id, null, payload.id, { event: payload.event });
     }
  } finally {
     client.release();
  }

  return res.json({ success: true });
});

// 4. Notify Event Trigger
webhookRouter.post('/events/notify', async (req: Request, res: Response) => {
  const payload = req.body;
  const step_run_id = payload.event.data.new?.id;
  const status = payload.event.data.new?.status;

  if (!step_run_id) return res.status(400).json({ message: 'No step_run_id' });

  // Loop Prevention: Only act if the row is exactly in 'completed' state 
  // (which is what the engine sets it to) and hasn't been processed by this webhook yet.
  if (status !== 'completed') {
     return res.json({ message: 'Ignored: status is not completed' });
  }

  const client = await getClient();
  try {
     // Verify this is actually a notify step to prevent firing on every completed step
     const stepRes = await client.query(`
       SELECT ws.type, sr.output 
       FROM step_runs sr
       JOIN workflow_steps ws ON sr.step_id = ws.id
       WHERE sr.id = $1
     `, [step_run_id]);
     
     const step = stepRes.rows[0];
     if (step?.type !== 'notify') {
       return res.json({ message: 'Ignored: not a notify step' });
     }

     const output = typeof step.output === 'string' ? JSON.parse(step.output) : step.output;
     if (output?.notified_at) {
       return res.json({ message: 'Ignored: already notified' });
     }

     console.log(`[NOTIFY EVENT] Sending notification for step_run ${step_run_id}`);
     
     // Update the output to mark it as notified, preventing future loops if the row is updated again
     const newOutput = { ...output, notified_at: new Date().toISOString() };
     await client.query(`UPDATE step_runs SET output = $1 WHERE id = $2`, [JSON.stringify(newOutput), step_run_id]);

  } finally {
     client.release();
  }
  
  return res.json({ success: true });
});
