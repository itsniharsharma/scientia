-- Indexes that duplicated the leading column of a unique index: every answer
-- slot written at a test's start and every save paid to maintain them.
DROP INDEX IF EXISTS "test_questions_testId_idx";
DROP INDEX IF EXISTS "responses_attemptId_idx";

-- A test's attempts are always read by status too (analytics, expiry,
-- re-scoring); this replaces the testId-only index.
DROP INDEX IF EXISTS "attempts_testId_idx";
CREATE INDEX "attempts_testId_status_idx" ON "attempts"("testId", "status");

-- The once-a-minute sweep for open attempts scanned the whole table.
CREATE INDEX "attempts_status_idx" ON "attempts"("status");
