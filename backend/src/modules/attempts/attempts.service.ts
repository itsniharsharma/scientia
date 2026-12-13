import { prisma } from '../../lib/prisma';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  UnprocessableError,
} from '../../shared/errors';
import { getCached, invalidate, CACHE_KEYS, TTL } from '../../shared/cache';
import { scoreResponse, isAttempted } from './score.service';
import { resolveTestStatus } from '../tests/tests.utils';
import {
  visibleTestWhere,
  visibleAttemptWhere,
  instituteRefSelect,
  toInstituteRef,
} from '../student/institute-access';
import type {
  AttemptDto,
  AttemptWithDetailsDto,
  AttemptTestMeta,
  ResponseDto,
  SelectedAnswer,
  CorrectAnswerSnapshot,
  TestOptionSnapshot,
} from '@scientia/types';
import type { SaveResponsesInput } from '@scientia/validators';
import { Prisma } from '@prisma/client';

// ─── DTOs ─────────────────────────────────────────────────────────────────────

type AttemptRecord = Prisma.AttemptGetPayload<Record<string, never>>;

function toAttemptDto(a: AttemptRecord): AttemptDto {
  return {
    id: a.id,
    studentId: a.studentId,
    testId: a.testId,
    startedAt: a.startedAt.toISOString(),
    submittedAt: a.submittedAt?.toISOString() ?? null,
    status: a.status,
    score: a.score,
    correctCount: a.correctCount,
    wrongCount: a.wrongCount,
    unattemptedCount: a.unattemptedCount,
  };
}

function toResponseDto(r: Prisma.ResponseGetPayload<Record<string, never>>): ResponseDto {
  return {
    id: r.id,
    attemptId: r.attemptId,
    testQuestionId: r.testQuestionId,
    selectedAnswerJson: r.selectedAnswerJson as SelectedAnswer | null,
    isCorrect: r.isCorrect,
    answeredAt: r.answeredAt?.toISOString() ?? null,
  };
}

// ─── Guards ───────────────────────────────────────────────────────────────────

async function requireAttemptOwner(attemptId: string, studentId: string) {
  const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new NotFoundError('Attempt not found');
  if (attempt.studentId !== studentId) throw new ForbiddenError('This is not your attempt');
  return attempt;
}

// Scores every response of an attempt and closes it as SUBMITTED (student
// pressed Submit / client timer fired) or EXPIRED (time ran out and the
// server closed it). Returns null if the attempt was no longer IN_PROGRESS —
// i.e. a concurrent request already finalized it.
//
// The DB work is a fixed four statements whatever the question count. It
// used to be one UPDATE per response inside an interactive transaction:
// those all run one after another on the transaction's single connection, so
// a 180-question NEET paper meant 180 sequential round trips from Render to
// the Supabase pooler. That blew through Prisma's 5 s interactive-transaction
// timeout ("Transaction already closed"), rolled everything back, and every
// student's Submit returned 500 — and the same code ran on auto-expiry, so
// the attempts could never be closed at all.
export async function finalizeAttempt(
  attemptId: string,
  status: 'SUBMITTED' | 'EXPIRED',
  submittedAt: Date = new Date(),
): Promise<AttemptRecord | null> {
  const responses = await prisma.response.findMany({
    where: { attemptId },
    select: {
      id: true,
      selectedAnswerJson: true,
      testQuestion: { select: { questionType: true, correctAnswerJson: true } },
    },
  });

  let totalScore = 0, correctCount = 0, wrongCount = 0, unattemptedCount = 0;
  const correctIds: string[] = [];
  for (const r of responses) {
    const { isCorrect, points } = scoreResponse(
      r.testQuestion.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
      r.selectedAnswerJson as SelectedAnswer | null,
      r.testQuestion.correctAnswerJson as unknown as CorrectAnswerSnapshot,
    );
    totalScore += points;
    if (isCorrect === null) unattemptedCount++;
    else if (isCorrect) { correctCount++; correctIds.push(r.id); }
    else wrongCount++;
  }

  return prisma.$transaction(
    async (tx) => {
      // Guarded on status so two racing finalizers (double-tap, or Submit
      // landing just as the window closes) can't both score the attempt.
      const closed = await tx.attempt.updateMany({
        where: { id: attemptId, status: 'IN_PROGRESS' },
        data: { status, submittedAt, score: totalScore, correctCount, wrongCount, unattemptedCount },
      });
      if (closed.count === 0) return null;

      // Unattempted responses are stored as isCorrect=false, as before.
      await tx.response.updateMany({ where: { attemptId }, data: { isCorrect: false } });
      if (correctIds.length > 0) {
        await tx.response.updateMany({ where: { id: { in: correctIds } }, data: { isCorrect: true } });
      }
      return tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    },
    // A handful of statements; generous limits so a slow pooler or a burst
    // of simultaneous submits at the bell queues instead of failing.
    { maxWait: 15_000, timeout: 20_000 },
  );
}

// Closes, as EXPIRED, every attempt of a test still IN_PROGRESS after its
// window has ended. Without this an attempt whose student never came back
// stays open forever and never reaches analytics. Returns how many closed.
export async function expireOverdueAttempts(testId: string): Promise<number> {
  const test = await prisma.test.findUnique({
    where: { id: testId },
    select: { scheduledAt: true, durationMinutes: true },
  });
  if (!test?.scheduledAt) return 0;
  const endMs = test.scheduledAt.getTime() + test.durationMinutes * 60 * 1000;
  if (Date.now() < endMs) return 0;

  const open = await prisma.attempt.findMany({
    where: { testId, status: 'IN_PROGRESS' },
    select: { id: true, studentId: true },
  });
  let closed = 0;
  for (const a of open) {
    if (await finalizeAttempt(a.id, 'EXPIRED')) {
      closed++;
      await invalidate(CACHE_KEYS.studentDashboard(a.studentId));
    }
  }
  if (closed > 0) await invalidate(CACHE_KEYS.analytics(testId));
  return closed;
}

// ─── Service Functions ────────────────────────────────────────────────────────

export async function startAttempt(
  studentId: string,
  testId: string,
): Promise<AttemptWithDetailsDto> {
  // Verify test exists and is SCHEDULED
  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: { testQuestions: { orderBy: { position: 'asc' } } },
  });
  if (!test) throw new NotFoundError('Test not found');

  // A student may only start a test scheduled into one of their batches, in
  // an institute they are enrolled in. Checked before anything else about
  // the test is revealed. (Previously any student could start any test id.)
  const canAccess = await prisma.test.count({
    where: { id: testId, ...visibleTestWhere(studentId) },
  });
  if (canAccess === 0) {
    throw new ForbiddenError('You do not have access to this test');
  }

  const resolvedStatus = resolveTestStatus(test);
  if (resolvedStatus === 'COMPLETED') {
    throw new UnprocessableError('This test has ended.');
  }
  if (resolvedStatus !== 'SCHEDULED') {
    throw new UnprocessableError('This test is not open for attempts');
  }
  // Block start before the scheduled time — resolveTestStatus doesn't distinguish pre-start
  if (test.scheduledAt && Date.now() < test.scheduledAt.getTime()) {
    throw new UnprocessableError('This test has not started yet');
  }
  if (test.testQuestions.length === 0) {
    throw new UnprocessableError('This test has no questions');
  }

  // One attempt per student per test
  const existing = await prisma.attempt.findUnique({
    where: { studentId_testId: { studentId, testId } },
  });
  if (existing) {
    throw new ConflictError('You have already started this test');
  }

  // Create attempt + blank response rows in a transaction.
  // The findUnique check above is not atomic with this create — under a
  // concurrent double-submit (e.g. a double-tap on "Start Test"), both
  // requests can pass the check before either commits, and the loser hits
  // the DB's own @@unique([studentId, testId]) constraint (Prisma P2002).
  // Caught here and converted to the same ConflictError the preflight
  // check already throws, instead of leaking a raw 500.
  let attempt;
  try {
    attempt = await prisma.$transaction(async (tx) => {
      const newAttempt = await tx.attempt.create({
        data: { studentId, testId },
      });

      await tx.response.createMany({
        data: test.testQuestions.map((tq) => ({
          attemptId: newAttempt.id,
          testQuestionId: tq.id,
        })),
      });

      return newAttempt;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ConflictError('You have already started this test');
    }
    throw err;
  }

  return buildAttemptWithDetails(attempt, test);
}

export async function getAttempt(
  attemptId: string,
  studentId: string,
): Promise<AttemptWithDetailsDto> {
  const attempt = await requireAttemptOwner(attemptId, studentId);

  const [test, savedResponses] = await Promise.all([
    prisma.test.findUnique({
      where: { id: attempt.testId },
      include: { testQuestions: { orderBy: { position: 'asc' } } },
    }),
    prisma.response.findMany({ where: { attemptId } }),
  ]);

  // Server-side enforcement: if the test window has closed and the attempt is still open,
  // score and expire it immediately so the client sees EXPIRED and redirects to results.
  if (attempt.status === 'IN_PROGRESS' && test?.scheduledAt) {
    const endMs = test.scheduledAt.getTime() + test.durationMinutes * 60 * 1000;
    if (Date.now() >= endMs) {
      const expired =
        (await finalizeAttempt(attemptId, 'EXPIRED')) ??
        (await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } }));
      await invalidate(
        CACHE_KEYS.analytics(attempt.testId),
        CACHE_KEYS.studentDashboard(studentId),
      );
      return buildAttemptWithDetails(expired, test, savedResponses);
    }
  }

  if (!test) throw new NotFoundError('Test not found');
  return buildAttemptWithDetails(attempt, test, savedResponses);
}

export async function saveResponses(
  attemptId: string,
  studentId: string,
  data: SaveResponsesInput,
): Promise<ResponseDto[]> {
  const attempt = await requireAttemptOwner(attemptId, studentId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new UnprocessableError('This attempt is no longer active');
  }

  // Reject answer saves after the test window has closed
  const testMeta = await prisma.test.findUnique({
    where: { id: attempt.testId },
    select: { scheduledAt: true, durationMinutes: true },
  });
  if (testMeta?.scheduledAt) {
    const endMs = testMeta.scheduledAt.getTime() + testMeta.durationMinutes * 60 * 1000;
    if (Date.now() >= endMs) {
      throw new UnprocessableError('Test time has ended');
    }
  }

  const now = new Date();

  await prisma.$transaction(
    data.responses.map((r) =>
      prisma.response.updateMany({
        where: { attemptId, testQuestionId: r.testQuestionId },
        data: {
          selectedAnswerJson:
            r.selectedAnswerJson !== null
              ? (r.selectedAnswerJson as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          answeredAt: now,
        },
      }),
    ),
  );

  const updated = await prisma.response.findMany({
    where: { attemptId, testQuestionId: { in: data.responses.map((r) => r.testQuestionId) } },
  });

  return updated.map(toResponseDto);
}

export async function submitAttempt(
  attemptId: string,
  studentId: string,
): Promise<AttemptDto> {
  const attempt = await requireAttemptOwner(attemptId, studentId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new UnprocessableError('This attempt has already been submitted');
  }

  const finalAttempt = await finalizeAttempt(attemptId, 'SUBMITTED');
  if (!finalAttempt) {
    throw new UnprocessableError('This attempt has already been submitted');
  }

  // Invalidate after DB write succeeds — never before
  await invalidate(
    CACHE_KEYS.analytics(attempt.testId),      // rankings + avg change
    CACHE_KEYS.studentDashboard(studentId),    // recent attempts + stats change
  );

  return toAttemptDto(finalAttempt);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildAttemptWithDetails(
  attempt: AttemptRecord,
  test: {
    id: string;
    name: string;
    durationMinutes: number;
    scheduledAt: Date;
    testQuestions: {
      id: string;
      testId: string;
      originalQuestionId: string | null;
      questionText: string | null;
      questionImageUrl: string | null;
      latexContent: string | null;
      questionType: string;
      optionsJson: Prisma.JsonValue;
      correctAnswerJson: Prisma.JsonValue;
      position: number;
      createdAt: Date;
      updatedAt: Date;
    }[];
  },
  savedResponses: Prisma.ResponseGetPayload<Record<string, never>>[] = [],
): AttemptWithDetailsDto {
  const testMeta: AttemptTestMeta = {
    id: test.id,
    name: test.name,
    durationMinutes: test.durationMinutes,
    scheduledAt: test.scheduledAt.toISOString(),
    questionCount: test.testQuestions.length,
  };

  const questions = test.testQuestions.map((tq) => ({
    id: tq.id,
    testId: tq.testId,
    originalQuestionId: tq.originalQuestionId,
    questionText: tq.questionText,
    questionImageUrl: tq.questionImageUrl,
    latexContent: tq.latexContent,
    questionType: tq.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
    optionsJson: tq.optionsJson as unknown as TestOptionSnapshot[],
    correctAnswerJson: tq.correctAnswerJson as unknown as CorrectAnswerSnapshot,
    position: tq.position,
    createdAt: tq.createdAt.toISOString(),
    updatedAt: tq.updatedAt.toISOString(),
  }));

  return {
    ...toAttemptDto(attempt),
    test: testMeta,
    questions,
    responses: savedResponses.map(toResponseDto),
  };
}

// ─── Attempt Review ───────────────────────────────────────────────────────────

export async function getAttemptReview(attemptId: string, studentId: string) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      test: {
        select: {
          name: true,
          testQuestions: { orderBy: { position: 'asc' } },
        },
      },
      responses: true,
    },
  });

  if (!attempt) throw new NotFoundError('Attempt not found');
  if (attempt.studentId !== studentId) throw new ForbiddenError('This is not your attempt');
  if (attempt.status !== 'SUBMITTED' && attempt.status !== 'EXPIRED') {
    throw new UnprocessableError('Attempt has not been submitted yet');
  }

  // Build a response lookup map: testQuestionId → response
  const responseMap = new Map(attempt.responses.map((r) => [r.testQuestionId, r]));

  const questions = attempt.test.testQuestions.map((tq) => {
    const response = responseMap.get(tq.id) ?? null;
    const selected = (response?.selectedAnswerJson ?? null) as SelectedAnswer | null;
    const correct = tq.correctAnswerJson as unknown as CorrectAnswerSnapshot;
    const options = (tq.optionsJson as unknown as TestOptionSnapshot[])
      .sort((a, b) => a.position - b.position)
      .map((opt) => ({
        id: opt.id,
        position: opt.position,
        optionText: opt.optionText,
        optionImageUrl: opt.optionImageUrl,
        latexContent: opt.latexContent ?? null,
        isCorrect: correct.type === 'choice' ? correct.optionIds.includes(opt.id) : false,
        wasSelected:
          selected?.type === 'choice' ? selected.optionIds.includes(opt.id) : false,
      }));

    // Derive status from selected answer (isCorrect in DB is stored as false for unattempted)
    const status: 'correct' | 'wrong' | 'skipped' =
      selected === null || !isAttempted(selected)
        ? 'skipped'
        : (response?.isCorrect ?? false)
          ? 'correct'
          : 'wrong';

    return {
      id: tq.id,
      position: tq.position,
      questionText: tq.questionText,
      questionImageUrl: tq.questionImageUrl,
      latexContent: tq.latexContent,
      questionType: tq.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
      options,
      selectedAnswer: selected,
      correctAnswer: correct,
      status,
    };
  });

  return {
    attempt: {
      id: attempt.id,
      score: attempt.score,
      correctCount: attempt.correctCount,
      wrongCount: attempt.wrongCount,
      unattemptedCount: attempt.unattemptedCount,
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      testName: attempt.test.name,
    },
    questions,
  };
}

// ─── Student Portal Queries ───────────────────────────────────────────────────

export async function listScheduledTests(studentId: string) {
  const tests = await prisma.test.findMany({
    where: { status: 'SCHEDULED', ...visibleTestWhere(studentId) },
    include: {
      _count: { select: { testQuestions: true } },
      attempts: { where: { studentId }, select: { id: true, status: true } },
      batch: { select: { name: true, organisation: instituteRefSelect } },
    },
    orderBy: { scheduledAt: 'asc' },
  });

  return tests
    .filter((t) => resolveTestStatus(t) === 'SCHEDULED')
    .map((t) => {
      const attempt = t.attempts[0] ?? null;
      return {
        id: t.id,
        name: t.name,
        batchName: t.batch?.name ?? null,
        scheduledAt: t.scheduledAt.toISOString(),
        durationMinutes: t.durationMinutes,
        questionCount: t._count.testQuestions,
        attempted: !!attempt,
        attemptId: attempt?.id ?? null,
        attemptStatus: (attempt?.status ?? null) as
          | 'IN_PROGRESS'
          | 'SUBMITTED'
          | 'EXPIRED'
          | null,
        institute: toInstituteRef(t.batch?.organisation),
      };
    });
}

export async function getStudentDashboard(studentId: string) {
  return getCached(
    CACHE_KEYS.studentDashboard(studentId),
    TTL.STUDENT_DASHBOARD,
    async () => {
      const [upcomingTests, recentAttempts, submittedStats] = await Promise.all([
        listScheduledTests(studentId),
        prisma.attempt.findMany({
          where: { ...visibleAttemptWhere(studentId), status: { in: ['SUBMITTED', 'EXPIRED'] } },
          include: {
            test: {
              select: {
                name: true,
                _count: { select: { testQuestions: true } },
                batch: { select: { organisation: instituteRefSelect } },
              },
            },
          },
          orderBy: { submittedAt: 'desc' },
          take: 5,
        }),
        prisma.attempt.aggregate({
          where: { ...visibleAttemptWhere(studentId), status: { in: ['SUBMITTED', 'EXPIRED'] } },
          _count: { id: true },
          _avg: { score: true },
        }),
      ]);

      const totalAttempts = submittedStats._count.id;
      const averageScore =
        submittedStats._avg.score !== null ? Math.round(submittedStats._avg.score) : null;

      return {
        upcomingTests: upcomingTests.filter((t) => !t.attempted),
        recentAttempts: recentAttempts.map((a) => ({
          id: a.id,
          studentId: a.studentId,
          testId: a.testId,
          startedAt: a.startedAt.toISOString(),
          submittedAt: a.submittedAt?.toISOString() ?? null,
          status: a.status,
          score: a.score,
          correctCount: a.correctCount,
          wrongCount: a.wrongCount,
          unattemptedCount: a.unattemptedCount,
          testName: a.test.name,
          questionCount: a.test._count.testQuestions,
          institute: toInstituteRef(a.test.batch?.organisation),
        })),
        stats: { totalAttempts, averageScore },
      };
    },
  );
}
