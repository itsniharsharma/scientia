/**
 * Read-only DB catalog for the Telegram conversation layer.
 * Telegram handlers import from here — never from Prisma directly.
 * Keeps the upload pipeline (UploadService and friends) fully isolated.
 */
import { prisma } from '../../lib/prisma';

export interface CatalogSubject { id: string; name: string; }
export interface CatalogChapter { id: string; name: string; subjectId: string; }
export interface CatalogTopic   { id: string; name: string; chapterId: string; }
export interface CatalogTeacher { id: string; username: string; }

// ── Subject queries ───────────────────────────────────────────────────────────

export async function getSubjects(): Promise<CatalogSubject[]> {
  return prisma.subject.findMany({
    orderBy: { name: 'asc' },
    select:  { id: true, name: true },
  });
}

export async function getSubjectById(id: string): Promise<CatalogSubject | null> {
  return prisma.subject.findUnique({
    where:  { id },
    select: { id: true, name: true },
  });
}

// ── Chapter queries ───────────────────────────────────────────────────────────

export async function getChaptersBySubject(subjectId: string): Promise<CatalogChapter[]> {
  return prisma.chapter.findMany({
    where:   { subjectId },
    orderBy: { name: 'asc' },
    select:  { id: true, name: true, subjectId: true },
  });
}

export async function getChapterById(id: string): Promise<CatalogChapter | null> {
  return prisma.chapter.findUnique({
    where:  { id },
    select: { id: true, name: true, subjectId: true },
  });
}

// ── Topic queries ─────────────────────────────────────────────────────────────

export async function getTopicsByChapter(chapterId: string): Promise<CatalogTopic[]> {
  return prisma.topic.findMany({
    where:   { chapterId },
    orderBy: { name: 'asc' },
    select:  { id: true, name: true, chapterId: true },
  });
}

export async function getTopicById(id: string): Promise<CatalogTopic | null> {
  return prisma.topic.findUnique({
    where:  { id },
    select: { id: true, name: true, chapterId: true },
  });
}

// ── Teacher identity ──────────────────────────────────────────────────────────

export async function getTeacherByTelegramUserId(
  telegramUserId: string,
): Promise<CatalogTeacher | null> {
  return prisma.teacher.findUnique({
    where:  { telegramUserId },
    select: { id: true, username: true },
  });
}

// ── Upload stats ──────────────────────────────────────────────────────────────

export async function countTodayUploads(teacherId: string): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  return prisma.uploadJob.count({
    where: {
      teacherId,
      status:    'COMPLETED',
      createdAt: { gte: startOfDay },
    },
  });
}

// ── /test: school → batch → test ──────────────────────────────────────────────
// Same scope as the website: the teacher's own schools, own batches, own tests.

export interface CatalogSchool { id: string; name: string; }
export interface CatalogBatch  { id: string; name: string; }
export interface CatalogTest {
  id: string;
  name: string;
  batchId: string | null;
  scheduledAt: Date;
  questionCount: number;
  /** A student has started: no questions can be added any more. */
  locked: boolean;
}

export async function getTeacherSchools(teacherId: string): Promise<CatalogSchool[]> {
  const rows = await prisma.teacherOrganisation.findMany({
    where:   { teacherId },
    select:  { organisation: { select: { id: true, name: true } } },
    orderBy: { organisation: { name: 'asc' } },
  });
  return rows.map((r) => r.organisation);
}

export async function getSchoolBatches(teacherId: string, organisationId: string): Promise<CatalogBatch[]> {
  return prisma.batch.findMany({
    where:   { teacherId, organisationId },
    orderBy: { name: 'asc' },
    select:  { id: true, name: true },
  });
}

const testSelect = {
  id: true, name: true, batchId: true, scheduledAt: true,
  _count: { select: { testQuestions: true, attempts: true } },
} as const;

function toCatalogTest(t: {
  id: string; name: string; batchId: string | null; scheduledAt: Date;
  _count: { testQuestions: number; attempts: number };
}): CatalogTest {
  return {
    id: t.id, name: t.name, batchId: t.batchId, scheduledAt: t.scheduledAt,
    questionCount: t._count.testQuestions, locked: t._count.attempts > 0,
  };
}

/** Newest first: the test being prepared is usually the latest one. */
export async function getBatchTests(teacherId: string, batchId: string): Promise<CatalogTest[]> {
  const tests = await prisma.test.findMany({
    where:   { teacherId, batchId },
    orderBy: { scheduledAt: 'desc' },
    select:  testSelect,
  });
  return tests.map(toCatalogTest);
}

/** The test with its section names in paper order; null unless the teacher owns it. */
export async function getTeacherTest(
  teacherId: string,
  testId: string,
): Promise<(CatalogTest & { sections: string[] }) | null> {
  const test = await prisma.test.findFirst({
    where:  { id: testId, teacherId },
    select: {
      ...testSelect,
      testQuestions: { select: { section: true }, orderBy: { position: 'asc' } },
    },
  });
  if (!test) return null;
  const sections = [...new Set(test.testQuestions.map((q) => q.section).filter((s): s is string => !!s))];
  return { ...toCatalogTest(test), sections };
}
