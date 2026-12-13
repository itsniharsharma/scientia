-- School handles: every school gets a permanent slug, and every teacher
-- login ID is "<handle>@<slug>" of a school that exists.

-- ── 1. organisations.slug ────────────────────────────────────────────────────
-- Backfill must match toSchoolSlug() in
-- backend/src/modules/organisations/school-handle.ts: strip everything but
-- ASCII letters/digits, then lowercase.
ALTER TABLE "organisations" ADD COLUMN "slug" TEXT;

UPDATE "organisations" SET "slug" = lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g'));

ALTER TABLE "organisations" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "organisations_slug_key" ON "organisations"("slug");

-- ── 2. teachers.schoolSlug ───────────────────────────────────────────────────
ALTER TABLE "teachers" ADD COLUMN "schoolSlug" TEXT;

-- Existing "name@school" teachers point at their school. If any of them
-- names a school that does not exist, the foreign key below fails and the
-- whole migration rolls back — such a username must be fixed by hand first.
UPDATE "teachers" SET "schoolSlug" = split_part("username", '@', 2)
WHERE position('@' in "username") > 0;

CREATE INDEX "teachers_schoolSlug_idx" ON "teachers"("schoolSlug");

ALTER TABLE "teachers" ADD CONSTRAINT "teachers_schoolSlug_fkey"
  FOREIGN KEY ("schoolSlug") REFERENCES "organisations"("slug")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- The username's school part and schoolSlug must agree. A username with "@"
-- has exactly one, a non-empty handle before it, and schoolSlug after it;
-- with no "@" (legacy accounts only) schoolSlug is NULL.
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_username_school_check" CHECK (
  ("schoolSlug" IS NULL AND position('@' in "username") = 0)
  OR (
    "schoolSlug" IS NOT NULL
    AND "username" ~ '^[a-z0-9_]+@[a-z0-9]+$'
    AND split_part("username", '@', 2) = "schoolSlug"
  )
);
