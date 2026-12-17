import { prisma } from '../../lib/prisma';
import { NotFoundError, ForbiddenError, UnprocessableError } from '../../shared/errors';
import { getCached, invalidate, CACHE_KEYS, TTL } from '../../shared/cache';
import { generateAndPersistTest } from './generation/generation.service';
import { resolveTestStatus } from './tests.utils';
import { summarizeIntegrity } from '../attempts/integrity.summary';
import { expireOpenAttempts, rescoreTest } from '../attempts/attempts.service';
import { isPastGrace, testEndsAt } from '../attempts/attempt-window';
import type {
  GenerateTestInput,
  UpdateTestInput,
  UpdateTestQuestionInput,
  AddReplacementQuestionInput,
  ReorderTestQuestionsInput,
  CreateTestQuestionInput,
} from '@scientia/validators';
import type {
  TestDto,
  TestWithQuestionsDto,
  TestQuestionDto,
  TestOptionSnapshot,
  CorrectAnswerSnapshot,
} from '@scientia/types';
import { Prisma } from '@prisma/client';
import type { QuestionContent } from '../papers/paper-file';

// ─── DTOs ────────────────────────────────────────────────────────────────────

type TestWithCount = Prisma.TestGetPayload<{
  include: {
    _count: { select: { testQuestions: true; attempts: true } };
    batch: { select: { name: true } };
  };
}>;

type TestWithQuestions = Prisma.TestGetPayload<{
  include: {
    testQuestions: { orderBy: { position: 'asc' } };
    batch: { select: { name: true } };
  };
}> & { _count?: { attempts: number } };

const countInclude = { _count: { select: { testQuestions: true, attempts: true } } } as const;

type TQ = Prisma.TestQuestionGetPayload<Record<string, never>>;

function toTestDto(t: TestWithCount): TestDto {
  return {
    id: t.id,
    name: t.name,
    teacherId: t.teacherId,
    subjectId: t.subjectId,
    batchId: t.batchId,
    batchName: t.batch?.name ?? null,
    durationMinutes: t.durationMinutes,
    scheduledAt: t.scheduledAt.toISOString(),
    status: resolveTestStatus(t) as TestDto['status'],
    questionCount: t._count.testQuestions,
    marksCorrect: t.marksCorrect,
    marksWrong: t.marksWrong,
    multiPartial: t.multiPartial,
    locked: t._count.attempts > 0,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

function toTestQuestionDto(tq: TQ): TestQuestionDto {
  return {
    id: tq.id,
    testId: tq.testId,
    originalQuestionId: tq.originalQuestionId ?? null,
    questionText: tq.questionText,
    questionImageUrl: tq.questionImageUrl,
    latexContent: tq.latexContent,
    questionType: tq.questionType,
    optionsJson: tq.optionsJson as unknown as TestOptionSnapshot[],
    correctAnswerJson: tq.correctAnswerJson as unknown as CorrectAnswerSnapshot,
    position: tq.position,
    section: tq.section,
    createdAt: tq.createdAt.toISOString(),
    updatedAt: tq.updatedAt.toISOString(),
  };
}

function toTestWithQuestionsDto(t: TestWithQuestions): TestWithQuestionsDto {
  return {
    id: t.id,
    name: t.name,
    teacherId: t.teacherId,
    subjectId: t.subjectId,
    batchId: t.batchId,
    batchName: t.batch?.name ?? null,
    durationMinutes: t.durationMinutes,
    scheduledAt: t.scheduledAt.toISOString(),
    status: resolveTestStatus(t) as TestWithQuestionsDto['status'],
    questionCount: t.testQuestions.length,
    marksCorrect: t.marksCorrect,
    marksWrong: t.marksWrong,
    multiPartial: t.multiPartial,
    locked: (t._count?.attempts ?? 0) > 0,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    questions: t.testQuestions.map(toTestQuestionDto),
  };
}

// ─── Guards ──────────────────────────────────────────────────────────────────

async function requireTestOwner(testId: string, teacherId: string) {
  const test = await prisma.test.findUnique({ where: { id: testId } });
  if (!test) throw new NotFoundError('Test not found');
  if (test.teacherId !== teacherId) throw new ForbiddenError('You do not own this test');
  return test;
}

// Once a student has started, the paper is frozen in shape: students hold
// these exact questions on screen and their answers are tied to them.
// Deleting one used to delete everyone's answers to it; adding one gave
// students who had started a question they could never answer.
const LOCKED_MESSAGE =
  'Students have already started this test, so questions can no longer be added, removed or reordered. ' +
  'You can still fix a question\'s text or its answer key — everyone is re-scored automatically.';

/**
 * Runs a change to a test's questions only while no student has started it,
 * holding the test row locked so a student can't start halfway through: their
 * start waits for this to finish (see startAttempt), and this sees any start
 * that got in first. Without the lock a student starting at that moment could
 * miss an answer slot for a question added in the same instant, and two quick
 * "add question" clicks took the same position and failed.
 */
async function withUnstartedTest<T>(
  testId: string,
  teacherId: string,
  change: (tx: Prisma.TransactionClient, test: { status: string }) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    const [test] = await tx.$queryRaw<Array<{ teacherId: string; status: string }>>`
      SELECT "teacherId", status::text AS status FROM tests WHERE id = ${testId} FOR UPDATE`;
    if (!test) throw new NotFoundError('Test not found');
    if (test.teacherId !== teacherId) throw new ForbiddenError('You do not own this test');
    // A separate statement on purpose: it reads after the lock is granted, so
    // it sees an attempt committed while we waited.
    const [{ started }] = await tx.$queryRaw<Array<{ started: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM attempts WHERE "testId" = ${testId}) AS started`;
    if (started) throw new UnprocessableError(LOCKED_MESSAGE, { code: 'TEST_LOCKED' });
    return change(tx, test);
  });
}

// ─── Service Functions ────────────────────────────────────────────────────────

export async function generateTest(
  teacherId: string,
  data: GenerateTestInput,
): Promise<TestWithQuestionsDto> {
  // The batch decides which students (and which institute) receive the test,
  // so it must be the teacher's own — same rule as scheduling a paper.
  if (data.batchId) {
    const batch = await prisma.batch.findUnique({ where: { id: data.batchId }, select: { teacherId: true } });
    if (!batch) throw new NotFoundError('Batch not found');
    if (batch.teacherId !== teacherId) throw new ForbiddenError('You do not own this batch');
  }
  const raw = await generateAndPersistTest(teacherId, data);
  await invalidate(CACHE_KEYS.teacherTests(teacherId));
  return toTestWithQuestionsDto(raw!);
}

/** Latest test date first; on the same date, the newest created first. */
function byTestDateDesc(a: TestDto, b: TestDto): number {
  return (
    Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt) ||
    Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export async function listTests(teacherId: string): Promise<TestDto[]> {
  const tests = await getCached(
    CACHE_KEYS.teacherTests(teacherId),
    TTL.TEACHER_TESTS,
    async () => {
      const rows = await prisma.test.findMany({
        where: { teacherId },
        include: {
          ...countInclude,
          batch: { select: { name: true } },
        },
      });
      return rows.map(toTestDto);
    },
  );
  // Sorted after the cache read, so the order is right whichever server
  // version wrote the cached copy.
  return tests.sort(byTestDateDesc);
}

export async function getTest(
  testId: string,
  teacherId: string,
): Promise<TestWithQuestionsDto> {
  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      testQuestions: { orderBy: { position: 'asc' } },
      batch: { select: { name: true } },
      _count: { select: { attempts: true } },
    },
  });
  if (!test) throw new NotFoundError('Test not found');
  if (test.teacherId !== teacherId) throw new ForbiddenError('You do not own this test');
  return toTestWithQuestionsDto(test);
}

export async function updateTest(
  testId: string,
  teacherId: string,
  data: UpdateTestInput,
): Promise<TestDto> {
  const current = await requireTestOwner(testId, teacherId);

  // Once students have started, the window and marking are fixed: moving the
  // start could end the test instantly for everyone writing it, setting it
  // back to DRAFT would hide it mid-exam, and a new scheme would change
  // scores under them. Renaming is always fine.
  const changesRules =
    (data.scheduledAt !== undefined && new Date(data.scheduledAt).getTime() !== current.scheduledAt.getTime()) ||
    (data.status !== undefined && data.status !== current.status) ||
    (data.marksCorrect !== undefined && data.marksCorrect !== current.marksCorrect) ||
    (data.marksWrong !== undefined && data.marksWrong !== current.marksWrong) ||
    (data.multiPartial !== undefined && data.multiPartial !== current.multiPartial);
  if (changesRules) {
    const started = await prisma.attempt.count({ where: { testId } });
    if (started > 0) {
      throw new UnprocessableError(
        'Students have already started this test, so its schedule, status and marking can no longer change.',
        { code: 'TEST_LOCKED' },
      );
    }
  }

  const updated = await prisma.test.update({
    where: { id: testId },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.scheduledAt !== undefined && { scheduledAt: new Date(data.scheduledAt) }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.marksCorrect !== undefined && { marksCorrect: data.marksCorrect }),
      ...(data.marksWrong !== undefined && { marksWrong: data.marksWrong }),
      ...(data.multiPartial !== undefined && { multiPartial: data.multiPartial }),
    },
    include: {
      ...countInclude,
      batch: { select: { name: true } },
    },
  });
  await invalidate(CACHE_KEYS.teacherTests(teacherId));
  return toTestDto(updated);
}

export async function deleteTest(testId: string, teacherId: string): Promise<void> {
  await withUnstartedTest(testId, teacherId, async (tx, test) => {
    if (test.status !== 'DRAFT') {
      throw new UnprocessableError('Only DRAFT tests can be deleted');
    }
    await tx.test.delete({ where: { id: testId } });
  });
  await invalidate(
    CACHE_KEYS.teacherTests(teacherId),
    CACHE_KEYS.analytics(testId),
  );
}

export async function updateTestQuestion(
  testId: string,
  questionId: string,
  teacherId: string,
  data: UpdateTestQuestionInput,
): Promise<TestQuestionDto> {
  // Both reads at once: the question (checked to be in the teacher's test)
  // and whether anyone has started.
  const [tq, attempts] = await Promise.all([
    prisma.testQuestion.findFirst({ where: { id: questionId, testId, test: { teacherId } } }),
    prisma.attempt.count({ where: { testId } }),
  ]);
  if (!tq) throw new NotFoundError('Test question not found');
  const started = attempts > 0;
  if (started && data.position !== undefined && data.position !== tq.position) {
    throw new UnprocessableError(LOCKED_MESSAGE, { code: 'TEST_LOCKED' });
  }

  // The answer key that scoring uses (correctAnswerJson) must follow the
  // options' isCorrect flags. It used to stay as it was, so "fixing" a
  // wrong answer in the options changed nothing for anyone's score.
  const oldKey = tq.correctAnswerJson as unknown as CorrectAnswerSnapshot;
  let newKey: CorrectAnswerSnapshot | null = null;

  if (data.optionsJson !== undefined && tq.questionType !== 'INTEGER') {
    if (started) {
      // Students' answers point at these option ids: the set must not change.
      const before = new Set((tq.optionsJson as unknown as TestOptionSnapshot[]).map((o) => o.id));
      const after = data.optionsJson.map((o) => o.id);
      if (after.length !== before.size || after.some((id) => !before.has(id))) {
        throw new UnprocessableError(
          'Students have already answered this question, so options can be edited or re-marked but not added or removed.',
          { code: 'TEST_LOCKED' },
        );
      }
    }
    newKey = { type: 'choice', optionIds: data.optionsJson.filter((o) => o.isCorrect).map((o) => o.id) };
  }
  if (data.integerAnswer !== undefined && tq.questionType === 'INTEGER') {
    newKey = { type: 'integer', value: data.integerAnswer };
  }
  const keyChanged = newKey !== null && !sameAnswerKey(oldKey, newKey);

  const updated = await prisma.testQuestion.update({
    where: { id: questionId },
    data: {
      ...(data.questionText !== undefined && { questionText: data.questionText }),
      ...(data.questionImageUrl !== undefined && { questionImageUrl: data.questionImageUrl }),
      ...(data.optionsJson !== undefined && { optionsJson: data.optionsJson }),
      ...(data.position !== undefined && { position: data.position }),
      ...(newKey !== null && { correctAnswerJson: newKey as unknown as Prisma.InputJsonValue }),
    },
  });

  // Corrected key after students have finished: re-score them all now.
  if (keyChanged && started) await rescoreTest(testId);
  return toTestQuestionDto(updated);
}

function sameAnswerKey(a: CorrectAnswerSnapshot, b: CorrectAnswerSnapshot): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'integer' && b.type === 'integer') return a.value === b.value;
  const x = [...(a as { optionIds: string[] }).optionIds].sort();
  const y = [...(b as { optionIds: string[] }).optionIds].sort();
  return x.length === y.length && x.every((id, i) => id === y[i]);
}

export async function deleteTestQuestion(
  testId: string,
  questionId: string,
  teacherId: string,
): Promise<void> {
  // Deleting a question would delete every student's answer to it.
  await withUnstartedTest(testId, teacherId, async (tx) => {
    const { count } = await tx.testQuestion.deleteMany({ where: { id: questionId, testId } });
    if (count === 0) throw new NotFoundError('Test question not found');
  });
  // Deleting a question changes the test's questionCount shown in the
  // teacher's cached test list — must invalidate or it stays stale for TTL.
  await invalidate(CACHE_KEYS.teacherTests(teacherId));
}

export async function addReplacementQuestion(
  testId: string,
  teacherId: string,
  data: AddReplacementQuestionInput,
): Promise<TestQuestionDto> {
  const question = await prisma.question.findUnique({
    where: { id: data.originalQuestionId },
    include: { options: { orderBy: { position: 'asc' } } },
  });
  if (!question) throw new NotFoundError('Question not found in question bank');
  if (question.status !== 'PUBLISHED') {
    throw new UnprocessableError('Only published questions can be added to a test');
  }

  const correctAnswer: CorrectAnswerSnapshot =
    question.type === 'INTEGER'
      ? { type: 'integer', value: question.integerAnswer }
      : { type: 'choice', optionIds: question.options.filter((o) => o.isCorrect).map((o) => o.id) };

  const optionsSnap: TestOptionSnapshot[] = question.options.map((o) => ({
    id: o.id,
    position: o.position,
    optionText: o.optionText,
    optionImageUrl: o.optionImageUrl,
    latexContent: o.latexContent,
    isCorrect: o.isCorrect,
  }));

  const tq = await withUnstartedTest(testId, teacherId, (tx) =>
    tx.testQuestion.create({
      data: {
        testId,
        originalQuestionId: question.id,
        questionText: question.questionText,
        questionImageUrl: question.questionImageUrl,
        latexContent: question.latexContent,
        questionType: question.type,
        optionsJson: JSON.parse(JSON.stringify(optionsSnap)),
        correctAnswerJson: correctAnswer as object,
        position: data.position,
      },
    }),
  );
  // Adding a replacement question changes the test's questionCount shown
  // in the teacher's cached test list — must invalidate or it stays stale.
  await invalidate(CACHE_KEYS.teacherTests(teacherId));
  return toTestQuestionDto(tq);
}

export async function reorderTestQuestions(
  testId: string,
  teacherId: string,
  data: ReorderTestQuestionsInput,
): Promise<void> {
  if (data.order.length === 0) return;
  await withUnstartedTest(testId, teacherId, async (tx) => {
    // Positions are unique per test, so moving Q1 to 2 while Q2 is still at 2
    // failed every time: reordering never worked. Park the moved questions on
    // negative positions first, then set the final ones — two statements.
    const ids = data.order.map((o) => o.id);
    const parked = await tx.$executeRaw`
      UPDATE test_questions SET position = -position - 1
      WHERE "testId" = ${testId} AND id = ANY(${ids}::text[])`;
    if (parked !== ids.length) throw new NotFoundError('Test question not found');
    const values = Prisma.join(data.order.map((o) => Prisma.sql`(${o.id}::text, ${o.position}::int)`));
    await tx.$executeRaw`
      UPDATE test_questions q SET position = v.position, "updatedAt" = ${new Date()}::timestamp(3)
      FROM (VALUES ${values}) AS v(id, position)
      WHERE q.id = v.id AND q."testId" = ${testId}`;
  });
}

// ─── In-review question authoring ────────────────────────────────────────────

export async function createTestQuestion(
  testId: string,
  teacherId: string,
  data: CreateTestQuestionInput,
): Promise<TestQuestionDto> {
  // Students who already started have no answer slot for a new question, and
  // the next position is read under the lock so two quick adds can't collide.
  const tq = await withUnstartedTest(testId, teacherId, async (tx) => {
    const agg = await tx.testQuestion.aggregate({ where: { testId }, _max: { position: true } });
    const nextPosition = (agg._max.position ?? 0) + 1;
    return data.publishToQuestionBank
      ? createPublishedQuestion(tx, testId, data, nextPosition)
      : createTestOnlyQuestion(tx, testId, data, nextPosition);
  });

  // Adding a question changes the test's questionCount shown in the
  // teacher's cached test list — must invalidate or it stays stale.
  await invalidate(CACHE_KEYS.teacherTests(teacherId));
  return toTestQuestionDto(tq);
}

function createTestOnlyQuestion(
  tx: Prisma.TransactionClient,
  testId: string,
  data: CreateTestQuestionInput,
  nextPosition: number,
) {
  const optionsSnap: TestOptionSnapshot[] = (data.options ?? []).map((o) => ({
    id: crypto.randomUUID(),
    position: o.position,
    optionText: o.optionText ?? null,
    optionImageUrl: o.optionImageUrl ?? null,
    latexContent: o.latexContent ?? null,
    isCorrect: o.isCorrect,
  }));

  const correctAnswer: CorrectAnswerSnapshot =
    data.questionType === 'INTEGER'
      ? { type: 'integer', value: data.integerAnswer ?? null }
      : { type: 'choice', optionIds: optionsSnap.filter((o) => o.isCorrect).map((o) => o.id) };

  return tx.testQuestion.create({
    data: {
      testId,
      originalQuestionId: null,
      questionText: data.questionText ?? null,
      questionImageUrl: data.questionImageUrl ?? null,
      latexContent: data.latexContent ?? null,
      questionType: data.questionType,
      optionsJson: optionsSnap as unknown as Prisma.InputJsonValue,
      correctAnswerJson: correctAnswer as unknown as Prisma.InputJsonValue,
      position: nextPosition,
    },
  });
}

// Publish path: the bank Question + Options, then the test's snapshot of it.
async function createPublishedQuestion(
  tx: Prisma.TransactionClient,
  testId: string,
  data: CreateTestQuestionInput,
  nextPosition: number,
) {
  const question = await tx.question.create({
    data: {
      topicId: data.topicId!,
      type: data.questionType,
      status: 'PUBLISHED',
      questionText: data.questionText ?? null,
      questionImageUrl: data.questionImageUrl ?? null,
      latexContent: data.latexContent ?? null,
      integerAnswer: data.integerAnswer ?? null,
      options: {
        create: (data.options ?? []).map((o) => ({
          position: o.position,
          optionText: o.optionText ?? null,
          optionImageUrl: o.optionImageUrl ?? null,
          latexContent: o.latexContent ?? null,
          isCorrect: o.isCorrect,
        })),
      },
    },
    include: { options: { orderBy: { position: 'asc' } } },
  });

  const snap: TestOptionSnapshot[] = question.options.map((o) => ({
    id: o.id,
    position: o.position,
    optionText: o.optionText,
    optionImageUrl: o.optionImageUrl,
    latexContent: o.latexContent,
    isCorrect: o.isCorrect,
  }));

  const answer: CorrectAnswerSnapshot =
    question.type === 'INTEGER'
      ? { type: 'integer', value: question.integerAnswer }
      : { type: 'choice', optionIds: snap.filter((o) => o.isCorrect).map((o) => o.id) };

  return tx.testQuestion.create({
    data: {
      testId,
      originalQuestionId: question.id,
      questionText: question.questionText,
      questionImageUrl: question.questionImageUrl,
      latexContent: question.latexContent,
      questionType: question.type,
      optionsJson: snap as unknown as Prisma.InputJsonValue,
      correctAnswerJson: answer as unknown as Prisma.InputJsonValue,
      position: nextPosition,
    },
  });
}

// ─── Photo questions from Telegram ───────────────────────────────────────────

export type PictureQuestionInput = QuestionContent & { imageUrl: string; section: string | null };

/**
 * Adds photographed questions after a test's last question: all of them or,
 * if anything fails, none. Same rule as adding one on the website — refused
 * once a student has started. Returns the question numbers they got.
 */
export async function addPictureQuestions(
  testId: string,
  teacherId: string,
  questions: PictureQuestionInput[],
): Promise<{ first: number; last: number; total: number }> {
  const result = await withUnstartedTest(testId, teacherId, async (tx) => {
    const [agg, before] = await Promise.all([
      tx.testQuestion.aggregate({ where: { testId }, _max: { position: true } }),
      tx.testQuestion.count({ where: { testId } }),
    ]);
    const start = (agg._max.position ?? 0) + 1;
    await tx.testQuestion.createMany({
      data: questions.map((q, i) => ({
        testId,
        originalQuestionId: null,
        questionImageUrl: q.imageUrl,
        questionType: q.questionType,
        optionsJson: q.optionsJson as unknown as Prisma.InputJsonValue,
        correctAnswerJson: q.correctAnswerJson as unknown as Prisma.InputJsonValue,
        position: start + i,
        section: q.section,
      })),
    });
    // Numbers as students see them: positions can have gaps after a delete.
    return { first: before + 1, last: before + questions.length, total: before + questions.length };
  });

  await invalidate(CACHE_KEYS.teacherTests(teacherId));
  return result;
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export async function getTestAnalytics(testId: string, teacherId: string) {
  // Ownership check always runs against DB — never cached. Prevents any
  // cross-teacher data leakage via shared cache key. The open attempts are
  // read alongside it (nothing is returned before the check passes).
  const [test, open] = await Promise.all([
    prisma.test.findUnique({
      where: { id: testId },
      select: { id: true, name: true, teacherId: true, scheduledAt: true, durationMinutes: true },
    }),
    prisma.attempt.findMany({
      where: { testId, status: 'IN_PROGRESS' },
      select: {
        id: true,
        studentId: true,
        testId: true,
        startedAt: true,
        isLate: true,
        student: { select: { username: true } },
      },
      orderBy: { startedAt: 'asc' },
    }),
  ]);
  if (!test) throw new NotFoundError('Test not found');
  if (test.teacherId !== teacherId) throw new ForbiddenError('You do not own this test');

  // Close attempts left open past the window (student never came back) so
  // they are scored and counted. Invalidates the cache below if any closed.
  const deadline = testEndsAt(test);
  const overdue = isPastGrace(deadline);
  if (overdue && open.length > 0) await expireOpenAttempts(open.map((a) => ({ ...a, test })));

  // Only the expensive attempt aggregation is cached.
  const aggregation = await getCached(
    CACHE_KEYS.analytics(testId),
    TTL.ANALYTICS,
    async () => {
      const finished = await prisma.attempt.findMany({
        // EXPIRED = time ran out; still a scored attempt that belongs in the results.
        where: { testId, status: { in: ['SUBMITTED', 'EXPIRED'] } },
        include: {
          student: { select: { username: true } },
          integrityEvents: { select: { episodeId: true, type: true, occurredAt: true } },
        },
        orderBy: { score: 'desc' },
      });
      // Written after the test ended by students who missed it: listed for
      // the teacher, but left out of the class scores, chart and summary.
      const attempts = finished.filter((a) => !a.isLate);
      const lateAttempts = finished
        .filter((a) => a.isLate)
        .map((a) => ({
          attemptId: a.id,
          username: a.student.username,
          score: a.score ?? 0,
          submittedAt: a.submittedAt?.toISOString() ?? null,
        }));

      const students = attempts.map((a) => ({
        attemptId: a.id,
        username: a.student.username,
        score: a.score ?? 0,
        status: a.status,
        submittedAt: a.submittedAt?.toISOString() ?? null,
        integrity: summarizeIntegrity(a.integrityEvents),
      }));

      const scores = students.map((s) => s.score);

      return {
        summary: {
          highestScore: scores.length > 0 ? Math.max(...scores) : null,
          lowestScore:  scores.length > 0 ? Math.min(...scores) : null,
          averageScore:
            scores.length > 0
              ? parseFloat((scores.reduce((sum, v) => sum + v, 0) / scores.length).toFixed(1))
              : null,
        },
        students,
        lateAttempts,
      };
    },
  );

  // Who is writing right now (never cached). Past the deadline they were
  // all just closed above. A late attempt is not part of the class sitting.
  const inProgress = (overdue ? [] : open.filter((a) => !a.isLate)).map((a) => ({
    attemptId: a.id,
    username: a.student.username,
    startedAt: a.startedAt.toISOString(),
    deadline: deadline.toISOString(),
  }));

  return {
    test: { id: test.id, name: test.name }, // always fresh from ownership check
    ...aggregation,
    inProgress,
  };
}

export async function getReplacementPool(testId: string, teacherId: string) {
  const test = await requireTestOwner(testId, teacherId);

  return prisma.question.findMany({
    where: {
      status: 'PUBLISHED',
      // Not already in this test — checked inside the same query.
      testQuestions: { none: { testId } },
      // A paper test has no subject: offer questions from every subject.
      ...(test.subjectId ? { topic: { chapter: { subjectId: test.subjectId } } } : {}),
    },
    include: { options: { orderBy: { position: 'asc' } } },
    orderBy: [{ appearanceCount: 'asc' }, { createdAt: 'asc' }],
    take: 100,
  });
}
