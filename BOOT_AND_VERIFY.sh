#!/bin/bash
set -e

echo "========================================================"
echo " Phase 6: Boot and Verify (Live Nhost Environment)"
echo "========================================================"

# 1. Initialize and Start Nhost
echo "[1] Starting Nhost local environment..."
nhost up

echo "[2] Applying Database Migrations & Metadata..."
nhost hasura migrate apply
nhost hasura metadata apply

# 2. Boot Backend (Background)
echo "[3] Starting Node.js execution engine (backend)..."
cd backend
npm install
npm run dev &
BACKEND_PID=$!

# 3. Boot Frontend (Background)
echo "[4] Starting Vite React frontend..."
cd ../frontend
npm install
npm run dev &
FRONTEND_PID=$!

echo "Waiting 10 seconds for services to settle..."
sleep 10

# 4. Instructions for Scenario Verification
echo "========================================================"
echo " SERVICES ARE RUNNING "
echo "========================================================"
echo "Frontend: http://localhost:5173"
echo "Nhost Dashboard: http://localhost:1337"
echo ""
echo "--- HOW TO VERIFY AUTHENTICATED ORG ISOLATION ---"
echo "1. Open the Nhost Dashboard (http://localhost:1337) and go to 'Users'."
echo "2. Create two users: owner_a@test.com and owner_b@test.com."
echo "3. In the Hasura Console (Data tab), insert two Organizations (Org A, Org B)."
echo "4. In 'org_members', map owner_a's UUID to Org A (role: owner), and owner_b's UUID to Org B (role: owner)."
echo "5. Open the Frontend (http://localhost:5173). You will see the new Real Nhost Sign-In screen."
echo "6. Sign in as owner_a@test.com. Build a workflow. Trigger a run."
echo "7. Sign out, and sign in as owner_b@test.com."
echo "8. Observe the Dashboard: It is empty. (Layer 1 RLS isolation proven via real JWT)."
echo ""
echo "--- HOW TO VERIFY AGAINST ID GUESSING ---"
echo "While logged in as owner_b@test.com, open the Network Tab, copy the Bearer JWT."
echo "Run a raw GraphQL cURL request targeting owner_a's exact workflow_id."
echo "Result will be '[]' or 'Item not found' because the JWT cryptographically guarantees x-hasura-user-id."
echo "========================================================"

echo "Press Ctrl+C to stop Node and Vite services."
wait $BACKEND_PID
wait $FRONTEND_PID
