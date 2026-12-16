-- A student who missed a test can still write it after it ends. Such an
-- attempt is timed from its own start and kept out of the class results.
ALTER TABLE "attempts" ADD COLUMN "isLate" BOOLEAN NOT NULL DEFAULT false;
