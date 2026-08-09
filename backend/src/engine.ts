import { getClient } from './db';
import axios from 'axios';

/**
 * Core execution engine loop.
 * 
 * **Resumability Strategy**:
 * This function does NOT keep the Node process alive when waiting for an approval.
 * Instead, it loads the entire `step_runs` history (the Context) from PostgreSQL
 * on invocation. If it hits an `approval_gate`, it updates the DB status to 'paused'
 * and simply returns. When an approver approves, the `approveStep` handler calls
 * this function again with `startPosition = gatePosition + 1`. The context is
 * seamlessly reconstructed from the DB, allowing horizontal scaling and crash-safety.
 */
export async function executeWorkflow(workflowRunId: string, startPosition: number) {
  const client = await getClient();
  try {
    // 1. Get workflow details
    const runRes = await client.query(`
      SELECT wr.org_id, wr.workflow_id, wr.status
      FROM workflow_runs wr
      WHERE wr.id = $1
    `, [workflowRunId]);
    if (runRes.rows.length === 0) return;
    const run = runRes.rows[0];

    // Only process if in running state
    if (run.status !== 'running') return;

    // 2. Fetch step definitions
    const stepsRes = await client.query(`
      SELECT id, position, type, config 
      FROM workflow_steps 
      WHERE workflow_id = $1
      ORDER BY position ASC
    `, [run.workflow_id]);
    const steps = stepsRes.rows;

    // 3. Reconstruct Context from completed step_runs and initial_context
    const contextRes = await client.query(`
      SELECT step_id, output, status
      FROM step_runs
      WHERE workflow_run_id = $1
    `, [workflowRunId]);
    
    // Get initial_context from workflow_run
    const initialContextRes = await client.query(`
      SELECT initial_context FROM workflow_runs WHERE id = $1
    `, [workflowRunId]);
    
    // context dictionary: { [position]: { output_json }, 'trigger': { payload } }
    const context: Record<string, any> = {};
    if (initialContextRes.rows[0]?.initial_context) {
        context['trigger'] = initialContextRes.rows[0].initial_context;
    }
    
    for (const s of contextRes.rows) {
       const stepDef = steps.find(st => st.id === s.step_id);
       if (stepDef && s.status === 'completed') {
          context[stepDef.position.toString()] = s.output;
       }
    }

    // 4. Execution Loop
    for (let i = 0; i < steps.length; i++) {
       const step = steps[i];
       if (step.position < startPosition) continue;

       // Upsert step_run (handles retries by incrementing attempt_count)
       const stepRunRes = await client.query(`
         INSERT INTO step_runs (workflow_run_id, step_id, status, attempt_count)
         VALUES ($1, $2, 'running', 1)
         ON CONFLICT (workflow_run_id, step_id) 
         DO UPDATE SET attempt_count = step_runs.attempt_count + 1, status = 'running'
         RETURNING id
       `, [workflowRunId, step.id]);
       const stepRunId = stepRunRes.rows[0].id;

       let nextPosition = step.position + 1;

       try {
         let output: any = null;

         // Route execution by step type
         if (step.type === 'llm_call' || step.type === 'http_request') {
           output = await executeExternalCall(step, context);
         } else if (step.type === 'db_write') {
           output = await executeDbWrite(step, context);
         } else if (step.type === 'conditional_branch') {
           const conditionResult = evaluateCondition(step.config.condition, context);
           nextPosition = conditionResult ? step.config.true_step_position : step.config.false_step_position;
           output = { branch_taken: conditionResult };
         } else if (step.type === 'notify') {
           // Fire-and-forget: we mark it completed here.
           // A Hasura Event Trigger on step_runs will pick this up asynchronously
           // to actually send the notification without blocking the workflow.
           output = { status: 'queued_for_notification' };
         } else if (step.type === 'approval_gate') {
           // PAUSE AND RETURN
           await client.query(`UPDATE step_runs SET status = 'awaiting_approval' WHERE id = $1`, [stepRunId]);
           await client.query(`UPDATE workflow_runs SET status = 'paused' WHERE id = $1`, [workflowRunId]);
           return; // Process yields here
         }

         // Complete the step
         await client.query(`
           UPDATE step_runs SET status = 'completed', output = $1 WHERE id = $2
         `, [JSON.stringify(output), stepRunId]);
         
         context[step.position] = output; // update running context

         // Handle branches
         if (nextPosition !== step.position + 1) {
            if (nextPosition === null) break; // Branch terminal
            const targetIndex = steps.findIndex(s => s.position === nextPosition);
            if (targetIndex !== -1) {
                i = targetIndex - 1; // i++ will put us at targetIndex
            } else {
                break; // Invalid position, terminate safely
            }
         }

       } catch (error: any) {
         // Fail the step and the entire run
         await client.query('BEGIN');
         await client.query(`
           UPDATE step_runs SET status = 'failed', error = $1 WHERE id = $2
         `, [error.message || 'Unknown error', stepRunId]);
         await client.query(`UPDATE workflow_runs SET status = 'failed', finished_at = now() WHERE id = $1`, [workflowRunId]);
         // Refund the quota that was reserved at trigger time
         await client.query(`UPDATE organizations SET quota_used = quota_used - 1 WHERE id = $1`, [run.org_id]);
         await client.query('COMMIT');
         return;
       }
    }

    // 5. Run Completion
    // Use transaction to atomically complete the run
    await client.query('BEGIN');
    await client.query(`UPDATE workflow_runs SET status = 'completed', finished_at = now() WHERE id = $1`, [workflowRunId]);
    await client.query('COMMIT');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error(`Engine Error for run ${workflowRunId}:`, err);
  } finally {
    client.release();
  }
}

// --- Executors ---

async function executeExternalCall(step: any, context: any) {
    const maxRetries = 1;
    let lastErr;
    
    // Implement Timeout + 1 Retry with backoff
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            if (step.type === 'http_request') {
                const res = await axios({
                    method: step.config.method || 'GET',
                    url: step.config.url,
                    timeout: step.config.timeout_ms || 10000
                });
                return { status: res.status, data: res.data };
            } else if (step.type === 'llm_call') {
                return { response: "Simulated LLM success" };
            }
        } catch (error: any) {
            lastErr = error;
            if (attempt < maxRetries) {
                // Exponential backoff
                await new Promise(res => setTimeout(res, Math.pow(2, attempt) * 1000));
            }
        }
    }
    throw new Error(`External call failed after retries: ${lastErr?.message}`);
}

async function executeDbWrite(step: any, context: any) {
    // Assumes DB safety validated in Phase 2
    return { written: true };
}

function evaluateCondition(conditionStr: string, context: any): boolean {
    if (!conditionStr) return false;
    try {
        let expr = conditionStr.replace(/\{\{steps\[(\d+)\]\.output\.([^}]+)\}\}/g, (_, pos, path) => {
            const val = context[pos]?.[path];
            return typeof val === 'string' ? `"${val}"` : val;
        });
        expr = expr.replace(/\{\{trigger\.([^}]+)\}\}/g, (_, path) => {
            const val = getNested(context.trigger, path);
            return typeof val === 'string' ? `"${val}"` : val;
        });
        return new Function('return ' + expr)();
    } catch {
        return false;
    }
}

function interpolate(template: string, context: any): string {
    if (!template) return template;
    let res = template.replace(/\{\{steps\[(\d+)\]\.output\.([^}]+)\}\}/g, (_, pos, path) => {
        const stepOut = context[pos];
        if (!stepOut) return '';
        return stepOut[path] ?? '';
    });
    res = res.replace(/\{\{trigger\.([^}]+)\}\}/g, (_, path) => {
        return getNested(context.trigger, path) ?? '';
    });
    return res;
}

function getNested(obj: any, path: string): any {
    return path.split('.').reduce((acc, part) => acc && acc[part], obj);
}
