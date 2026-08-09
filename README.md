# Workflow Engine Deployment Guide

## Local Setup Requirements
- Docker & Docker Compose
- Nhost CLI
- Node.js (v18+)

## 1. Bootstrapping Nhost
Run the following commands to initialize the local Nhost stack (Hasura, Postgres, Auth):
```bash
nhost up
```

## 2. Database Migrations & Metadata
Apply the Phase 1 and 2 schema/metadata to Hasura. We use the Nhost CLI to push the local migrations.
```bash
nhost hasura migrate apply
nhost hasura metadata apply
```

## 3. Running the Backend Action Handlers
The execution engine lives in `/backend`.
```bash
cd backend
npm install
npm run dev
```
*Note: Make sure to expose the backend via ngrok if configuring external webhooks, or point Hasura Actions to `http://host.docker.internal:3000`.*

## 4. Starting the Frontend
The frontend is a Vite SPA located in `/frontend`.
```bash
cd frontend
npm install
npm run dev
```

## 5. Seed Data & Scenario Reproduction
To reproduce the demo scenario:
1. Register two users via the Nhost Auth API.
2. Insert two organizations into the DB and assign the users as `owner` of Org A and Org B via `org_members`.
3. As Org A's owner, construct a workflow with `llm_call`, `http_request`, and `conditional_branch`.
4. Trigger the workflow manually and via the webhook endpoint `POST /webhook/:workflow_id`.
5. Login as Org B and attempt to query Org A's `workflow_runs`. Hasura Layer 1 will securely block the request.
