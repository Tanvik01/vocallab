import { Pool } from 'pg';
import dotenv from 'dotenv';
dotenv.config();

// Create a connection pool to PostgreSQL using the same connection string as Hasura.
// This allows the backend to perform transactional updates that bypass Hasura's row-level
// security (e.g., updating workflow_runs status), which the calling 'user' role is denied.
const pool = new Pool({
  connectionString: process.env.HASURA_GRAPHQL_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/postgres'
});

export const query = (text: string, params?: any[]) => pool.query(text, params);
export const getClient = () => pool.connect();
