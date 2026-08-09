-- pgcrypto: provides gen_random_uuid() on Postgres < 13.
-- On Postgres 14+ gen_random_uuid() is a built-in; this is a safe no-op.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- btree_gist: enables exclusion constraints on non-geometric types if needed
-- in future phases (e.g., non-overlapping schedule windows).
CREATE EXTENSION IF NOT EXISTS btree_gist;
