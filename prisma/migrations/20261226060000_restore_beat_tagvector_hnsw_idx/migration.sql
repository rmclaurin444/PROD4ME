-- Restore the HNSW index dropped by 20261226052302_admin_support_console.
-- CONCURRENTLY cannot run inside a transaction, so this statement is alone.
CREATE INDEX CONCURRENTLY "Beat_tagVector_hnsw_idx" ON "Beat" USING hnsw ("tagVector" vector_cosine_ops);
