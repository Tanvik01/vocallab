import { Request, Response } from 'express';
import { startWorkflow } from '../core/startWorkflow';
import { z } from 'zod';

const BodySchema = z.object({
  action: z.object({ name: z.string() }),
  input: z.object({
    workflow_id: z.string().uuid(),
    idempotency_key: z.string().nullable().optional()
  }),
  session_variables: z.record(z.string()).nullable().optional()
});

export const triggerWorkflowRunHandler = async (req: Request, res: Response) => {
  try {
    const parsed = BodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: 'Invalid input', errors: parsed.error.format() });
    }

    const { workflow_id, idempotency_key } = parsed.data.input;
    const userId = parsed.data.session_variables?.['x-hasura-user-id'];

    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized: missing user id' });
    }

    const result = await startWorkflow(workflow_id, userId, idempotency_key ?? undefined);
    
    if (result.error) {
       return res.status(result.code).json({ message: result.error });
    }

    return res.json({
      workflow_run_id: result.runId,
      status: result.status
    });

  } catch (error: any) {
    console.error('triggerWorkflowRun error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};
