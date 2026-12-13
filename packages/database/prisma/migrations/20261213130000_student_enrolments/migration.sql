-- Students can now join institutes themselves (Join Community), and an
-- institute's batches and tests are visible to a student only while they are
-- enrolled in that institute.

-- 1. A self-joined enrolment has no assigning teacher.
ALTER TABLE "student_organisations" ALTER COLUMN "assignedByTeacherId" DROP NOT NULL;

-- 2. Batches created before institutes existed have no institute. Attach each
--    to its teacher's institute when the teacher belongs to exactly one;
--    otherwise (no institute, or several) it is left alone.
UPDATE "batches" AS b
SET "organisationId" = m."organisationId"
FROM (
  SELECT "teacherId", min("organisationId") AS "organisationId"
  FROM "teacher_organisations"
  GROUP BY "teacherId"
  HAVING count(*) = 1
) AS m
WHERE b."organisationId" IS NULL
  AND b."teacherId" = m."teacherId";

-- 3. Keep every existing student's access: anyone in an institute's batch is
--    enrolled in that institute (as if added by the batch's teacher). Existing
--    enrolments are left exactly as they are.
INSERT INTO "student_organisations" ("studentId", "organisationId", "assignedByTeacherId", "createdAt")
SELECT bs."studentId", b."organisationId", min(b."teacherId"), CURRENT_TIMESTAMP
FROM "batch_students" AS bs
JOIN "batches" AS b ON b."id" = bs."batchId"
WHERE b."organisationId" IS NOT NULL
GROUP BY bs."studentId", b."organisationId"
ON CONFLICT ("studentId", "organisationId") DO NOTHING;
