-- Exam reliability (all additive; existing rows keep today's behaviour).

-- Per-test marking scheme. Defaults are the scheme every test has used so far.
ALTER TABLE "tests" ADD COLUMN "marksCorrect" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "tests" ADD COLUMN "marksWrong" INTEGER NOT NULL DEFAULT -1;
ALTER TABLE "tests" ADD COLUMN "multiPartial" BOOLEAN NOT NULL DEFAULT false;

-- Teacher-granted extra time / reopen, per attempt.
ALTER TABLE "attempts" ADD COLUMN "deadlineOverride" TIMESTAMP(3);

-- "Mark for review" kept on the server, so it follows the student across devices.
ALTER TABLE "responses" ADD COLUMN "markedForReview" BOOLEAN NOT NULL DEFAULT false;

-- A question that students have answered can no longer be deleted (and take
-- their answers with it). Was ON DELETE CASCADE.
ALTER TABLE "responses" DROP CONSTRAINT "responses_testQuestionId_fkey";
ALTER TABLE "responses" ADD CONSTRAINT "responses_testQuestionId_fkey"
  FOREIGN KEY ("testQuestionId") REFERENCES "test_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
