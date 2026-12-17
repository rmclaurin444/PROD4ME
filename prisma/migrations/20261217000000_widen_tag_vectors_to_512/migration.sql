-- Widen tag/taste vectors from 256 to 512 slots (after synonym tag merges
-- freed slot headroom). Existing 256-dim vectors are zero-padded to 512 dims,
-- which preserves cosine similarity exactly; HNSW index is recreated for the
-- new column type.

DROP INDEX IF EXISTS "Beat_tagVector_hnsw_idx";

ALTER TABLE "Beat" ADD COLUMN "tagVector_512" vector(512);
ALTER TABLE "User" ADD COLUMN "tasteVector_512" vector(512);

UPDATE "Beat"
SET "tagVector_512" = (
    '[' || array_to_string(
        array_cat(
            string_to_array(btrim("tagVector"::text, '[]'), ','),
            array_fill('0'::text, ARRAY[256])
        ),
        ','
    ) || ']'
)::vector
WHERE "tagVector" IS NOT NULL;

UPDATE "User"
SET "tasteVector_512" = (
    '[' || array_to_string(
        array_cat(
            string_to_array(btrim("tasteVector"::text, '[]'), ','),
            array_fill('0'::text, ARRAY[256])
        ),
        ','
    ) || ']'
)::vector
WHERE "tasteVector" IS NOT NULL;

ALTER TABLE "Beat" DROP COLUMN "tagVector";
ALTER TABLE "Beat" RENAME COLUMN "tagVector_512" TO "tagVector";

ALTER TABLE "User" DROP COLUMN "tasteVector";
ALTER TABLE "User" RENAME COLUMN "tasteVector_512" TO "tasteVector";

CREATE INDEX "Beat_tagVector_hnsw_idx" ON "Beat" USING hnsw ("tagVector" vector_cosine_ops);

-- Trigger now assigns slots up to 511 before returning NULL.
CREATE OR REPLACE FUNCTION assign_tag_vector_index() RETURNS trigger AS $$
DECLARE
    next_index INTEGER;
BEGIN
    IF NEW."vectorIndex" IS NOT NULL THEN
        RETURN NEW;
    END IF;
    SELECT COALESCE(MAX("vectorIndex"), -1) + 1 INTO next_index FROM "Tag";
    IF next_index >= 512 THEN
        NEW."vectorIndex" := NULL;
    ELSE
        NEW."vectorIndex" := next_index;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
