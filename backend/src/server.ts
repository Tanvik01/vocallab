import express from 'express';
import { triggerWorkflowRunHandler } from './handlers/triggerWorkflowRun';
import { approveStepHandler } from './handlers/approveStep';
import { webhookRouter } from './routes/webhooks';

const app = express();
app.use(express.json());

// Auth middleware for internal Hasura -> Backend calls
const actionAuth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const secret = req.headers['x-hasura-admin-secret'];
  const expected = process.env.HASURA_GRAPHQL_ADMIN_SECRET || 'myadminsecretkey';
  
  if (secret !== expected) {
    return res.status(401).json({ message: 'Unauthorized action call: Invalid admin secret' });
  }
  next();
};

app.post('/actions/triggerWorkflowRun', actionAuth, triggerWorkflowRunHandler);
app.post('/actions/approveStep', actionAuth, approveStepHandler);

// Mount Trigger Webhooks (Auth handled per route based on trigger configs)
app.use('/', webhookRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Workflow Action Handler server running on port ${PORT}`);
});
