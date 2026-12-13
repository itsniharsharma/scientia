-- teachers.telegramUserId and the upload_jobs table were added to the live
-- database outside migrations (db push), so a database built from
-- migrations alone was missing them. Everything here is idempotent: on the
-- live database (which already has all of it) this is a no-op; on a fresh
-- database it creates exactly what schema.prisma describes.

DO $$ BEGIN
  CREATE TYPE "UploadSource" AS ENUM ('TELEGRAM', 'WEB_ADMIN', 'ANDROID', 'IOS', 'BULK_IMPORT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "UploadJobStatus" AS ENUM ('RECEIVED', 'VALIDATING', 'DOWNLOADING', 'COMPRESSING', 'UPLOADING', 'CREATING_QUESTION', 'COMPLETED', 'FAILED', 'ORPHANED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "teachers" ADD COLUMN IF NOT EXISTS "telegramUserId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "teachers_telegramUserId_key" ON "teachers"("telegramUserId");

CREATE TABLE IF NOT EXISTS "upload_jobs" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "uploadSource" "UploadSource" NOT NULL,
    "status" "UploadJobStatus" NOT NULL DEFAULT 'RECEIVED',
    "failedStep" TEXT,
    "errorMessage" TEXT,
    "cloudinaryPublicId" TEXT,
    "questionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "upload_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "upload_jobs_questionId_key" ON "upload_jobs"("questionId");
CREATE INDEX IF NOT EXISTS "upload_jobs_status_idx" ON "upload_jobs"("status");
CREATE INDEX IF NOT EXISTS "upload_jobs_teacherId_idx" ON "upload_jobs"("teacherId");
CREATE INDEX IF NOT EXISTS "upload_jobs_teacherId_status_createdAt_idx" ON "upload_jobs"("teacherId", "status", "createdAt");

DO $$ BEGIN
  ALTER TABLE "upload_jobs" ADD CONSTRAINT "upload_jobs_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teachers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "upload_jobs" ADD CONSTRAINT "upload_jobs_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "upload_jobs" ADD CONSTRAINT "upload_jobs_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
