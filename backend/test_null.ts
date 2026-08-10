import { getClient } from './src/db';
import { triggerWorkflowRunHandler } from './src/handlers/triggerWorkflowRun';
import { Request, Response } from 'express';

async function run() {
  const client = await getClient();
  try {
    const userRes = await client.query('SELECT id FROM users LIMIT 1');
    if (userRes.rows.length === 0) {
      console.log('No users found in DB');
      return;
    }
    const userId = userRes.rows[0].id;

    const wfRes = await client.query('SELECT id FROM workflows LIMIT 1');
    if (wfRes.rows.length === 0) {
      console.log('No workflows found in DB');
      return;
    }
    const workflowId = wfRes.rows[0].id;

    console.log(`Testing with user ${userId} and workflow ${workflowId}`);

    const req = {
      body: {
        action: { name: 'triggerWorkflowRun' },
        input: {
          workflow_id: workflowId,
          idempotency_key: null
        },
        session_variables: {
          'x-hasura-user-id': userId
        }
      }
    } as any;

    const res = {
      status: (code: number) => {
        console.log(`Status: ${code}`);
        return res;
      },
      json: (data: any) => {
        console.log('Response:', data);
        return res;
      }
    } as any;

    await triggerWorkflowRunHandler(req, res);
  } finally {
    client.release();
    process.exit(0);
  }
}

run().catch(console.error);
