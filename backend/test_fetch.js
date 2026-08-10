async function run() {
  const res = await fetch('http://localhost:3000/actions/triggerWorkflowRun', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hasura-admin-secret': 'myadminsecretkey' // Default from server.ts
    },
    body: JSON.stringify({
      action: { name: 'triggerWorkflowRun' },
      input: {
        workflow_id: '123e4567-e89b-12d3-a456-426614174000', // valid UUID
        idempotency_key: null
      },
      session_variables: {
        'x-hasura-user-id': '123e4567-e89b-12d3-a456-426614174000'
      }
    })
  });
  const data = await res.json();
  console.log('Status:', res.status);
  console.log('Response:', data);
}

run();
