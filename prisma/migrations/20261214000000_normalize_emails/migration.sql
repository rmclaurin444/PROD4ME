-- normalize_emails: canonical form for every stored email so the
-- case-sensitive unique index on "User".email acts as a case-insensitive
-- guarantee ("Test@Gmail.com " and "test@gmail.com" become the same value).
-- App code normalizes every write (lib/normalize-email.ts); this one-off
-- backfills pre-existing rows.
--
-- Deploy note: if any two rows already collide after normalization
-- (case/whitespace variants of the same email), the UPDATE fails — resolve
-- duplicates FIRST (see the duplicate query in the deploy runbook).

-- canonicalize account emails
UPDATE "User"
SET "email" = LOWER(TRIM("email"))
WHERE "email" <> LOWER(TRIM("email"));

-- canonicalize in-flight email-change targets too
UPDATE "User"
SET "pendingEmail" = LOWER(TRIM("pendingEmail"))
WHERE "pendingEmail" IS NOT NULL
  AND "pendingEmail" <> LOWER(TRIM("pendingEmail"));
