-- Papers uploaded from now on are split into sections instead of having one
-- subject. Existing papers and tests keep their subject and get no section.
ALTER TABLE "papers" ALTER COLUMN "subjectId" DROP NOT NULL;
ALTER TABLE "tests" ALTER COLUMN "subjectId" DROP NOT NULL;
ALTER TABLE "paper_questions" ADD COLUMN "section" TEXT;
ALTER TABLE "test_questions" ADD COLUMN "section" TEXT;
