-- Trigram GIN index on User.name.
CREATE INDEX CONCURRENTLY "User_name_trgm_idx" ON "User" USING gin ("name" gin_trgm_ops);
