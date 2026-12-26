-- Trigram GIN index on User.username.
CREATE INDEX CONCURRENTLY "User_username_trgm_idx" ON "User" USING gin ("username" gin_trgm_ops);
