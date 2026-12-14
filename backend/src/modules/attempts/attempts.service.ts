import { prisma } from '../../lib/prisma';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  UnprocessableError,
} from '../../shared/errors';
import { getCached, invalidate, CACHE_KEYS, TTL } from '../../shared/cache';
import { logger } from '../../shared/logger';
import { scoreResponse, isAttempted, type MarkingScheme } from './score.service';
import { resolveTestStatus } from '../tests/tests.utils';
import {
  attemptDeadline,
  isPastGrace,
  reviewOpensAt,
  testEndsAt,
} from './attempt-window';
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
  ExamQuestionDto,
  ResponseDto,
  SelectedAnswer,
  CorrectAnswerSnapshot,
  TestOptionSnapshot,
} from '@scientia/types';
import type { SaveResponsesInput } from '@scientia/validators';
import { Prisma } from '@prisma/client';

// Stable reasons the exam screen acts on (see the website's answer outbox).
export const ATTEMPT_ERRORS = {
  /** The attempt is already submitted / expired. */
  CLOSED: 'ATTEMPT_CLOSED',
  /** The student's time (plus the in-flight grace) is over. */
  TIME_UP: 'TIME_UP',
  /** Answers and solutions are not open yet. */
  REVIEW_LOCKED: 'REVIEW_LOCKED',
} as const;

// ─── DTOs ─────────────────────────────────────────────────────────────────────

type AttemptRecord = Prisma.AttemptGetPayload<Record<string, never>>;

type TestForAttempt = Prisma.TestGetPayload<{ include: { testQuestions: true } }>;

function toAttemptDto(a: AttemptRecord, deadline: Date): AttemptDto {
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
    deadline: deadline.toISOString(),
  };
}

function toResponseDto(r: Prisma.ResponseGetPayload<Record<string, never>>): ResponseDto {
  return {
    id: r.id,
    attemptId: r.attemptId,
    testQuestionId: r.testQuestionId,
    selectedAnswerJson: r.selectedAnswerJson as SelectedAnswer | null,
    // Never reveal correctness while the attempt is open (it is null then anyway).
    isCorrect: r.isCorrect,
    answeredAt: r.answeredAt?.toISOString() ?? null,
    markedForReview: r.markedForReview,
  };
}

function schemeOf(test: MarkingScheme): MarkingScheme {
  return { marksCorrect: test.marksCorrect, marksWrong: test.marksWrong, multiPartial: test.multiPartial };
}

// The exam screen gets the question and its options — never the answer key.
// (It used to receive correctAnswerJson and each option's isCorrect, so any
// student could read every answer in the browser's network tab.)
function toExamQuestion(tq: TestForAttempt['testQuestions'][number]): ExamQuestionDto {
  const options = (tq.optionsJson as unknown as TestOptionSnapshot[]) ?? [];
  return {
    id: tq.id,
    position: tq.position,
    questionText: tq.questionText,
    questionImageUrl: tq.questionImageUrl,
    latexContent: tq.latexContent,
    questionType: tq.questionType as ExamQuestionDto['questionType'],
    optionsJson: options.map((o) => ({
      id: o.id,
      position: o.position,
      optionText: o.optionText,
      optionImageUrl: o.optionImageUrl,
      latexContent: o.latexContent ?? null,
    })),
  };
}

async function latestOverride(testId: string): Promise<Date | null> {
  const agg = await prisma.attempt.aggregate({ where: { testId }, _max: { deadlineOverride: true } });
  return agg._max.deadlineOverride;
}

async function buildAttemptWithDetails(
  attempt: AttemptRecord,
  test: TestForAttempt,
  savedResponses: Prisma.ResponseGetPayload<Record<string, never>>[],
): Promise<AttemptWithDetailsDto> {
  const deadline = attemptDeadline(attempt, test);
  const testMeta: AttemptTestMeta = {
    id: test.id,
    name: test.name,
    durationMinutes: test.durationMinutes,
    scheduledAt: test.scheduledAt.toISOString(),
    endsAt: testEndsAt(test).toISOString(),
    questionCount: test.testQuestions.length,
    maxScore: test.testQuestions.length * test.marksCorrect,
    ...schemeOf(test),
  };

  return {
    ...toAttemptDto(attempt, deadline),
    test: testMeta,
    questions: test.testQuestions.map(toExamQuestion),
    responses: savedResponses.map(toResponseDto),
    serverNow: new Date().toISOString(),
    reviewAvailableAt: reviewOpensAt(test, await latestOverride(test.id)).toISOString(),
  };
}

// ─── Guards ───────────────────────────────────────────────────────────────────

async function requireAttemptOwner(attemptId: string, studentId: string) {
  const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new NotFoundError('Attempt not found');
  if (attempt.studentId !== studentId) throw new ForbiddenError('This is not your attempt');
  return attempt;
}

// ─── Scoring ──────────────────────────────────────────────────────────────────

interface AttemptScores {
  totalScore: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  correctIds: string[];
}

async function computeAttemptScores(attemptId: string): Promise<AttemptScores> {
  const [responses, attempt] = await Promise.all([
    prisma.response.findMany({
      where: { attemptId },
      select: {
        id: true,
        selectedAnswerJson: true,
        testQuestion: { select: { questionType: true, correctAnswerJson: true } },
      },
    }),
    prisma.attempt.findUniqueOrThrow({
      where: { id: attemptId },
      select: { test: { select: { marksCorrect: true, marksWrong: true, multiPartial: true } } },
    }),
  ]);
  const scheme = schemeOf(attempt.test);

  const scores: AttemptScores = { totalScore: 0, correctCount: 0, wrongCount: 0, unattemptedCount: 0, correctIds: [] };
  for (const r of responses) {
    const { isCorrect, points } = scoreResponse(
      r.testQuestion.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
      r.selectedAnswerJson as SelectedAnswer | null,
      r.testQuestion.correctAnswerJson as unknown as CorrectAnswerSnapshot,
      scheme,
    );
    scores.totalScore += points;
    if (isCorrect === null) scores.unattemptedCount++;
    else if (isCorrect) {
      scores.correctCount++;
      scores.correctIds.push(r.id);
    } else scores.wrongCount++;
  }
  return scores;
}

// Writes scores in a fixed four statements whatever the question count. It
// used to be one UPDATE per response inside an interactive transaction: a
// 180-question paper meant 180 sequential round trips and blew Prisma's 5 s
// transaction timeout, so every Submit returned 500.
async function writeScores(
  attemptId: string,
  scores: AttemptScores,
  guard: Prisma.AttemptWhereInput,
  extra: Prisma.AttemptUpdateManyMutationInput,
): Promise<AttemptRecord | null> {
  const { correctIds, totalScore, correctCount, wrongCount, unattemptedCount } = scores;
  return prisma.$transaction(
    async (tx) => {
      // Guarded so two racing writers (double-tap, Submit landing just as the
      // window closes) can't both apply.
      const updated = await tx.attempt.updateMany({
        where: { id: attemptId, ...guard },
        data: { ...extra, score: totalScore, correctCount, wrongCount, unattemptedCount },
      });
      if (updated.count === 0) return null;
      // Unattempted responses are stored as isCorrect=false.
      await tx.response.updateMany({ where: { attemptId }, data: { isCorrect: false } });
      if (correctIds.length > 0) {
        await tx.response.updateMany({ where: { id: { in: correctIds } }, data: { isCorrect: true } });
      }
      return tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    },
    // Generous limits so a burst of submits at the bell queues instead of failing.
    { maxWait: 15_000, timeout: 20_000 },
  );
}

/**
 * Scores and closes an attempt as SUBMITTED or EXPIRED. Returns null if it was
 * no longer IN_PROGRESS (a concurrent request already closed it).
 */
export async function finalizeAttempt(
  attemptId: string,
  status: 'SUBMITTED' | 'EXPIRED',
  submittedAt: Date = new Date(),
): Promise<AttemptRecord | null> {
  const scores = await computeAttemptScores(attemptId);
  return writeScores(attemptId, scores, { status: 'IN_PROGRESS' }, { status, submittedAt });
}

/** Recomputes a closed attempt's score, e.g. after the teacher corrects an answer key. */
async function rescoreAttempt(attemptId: string): Promise<boolean> {
  const scores = await computeAttemptScores(attemptId);
  const done = await writeScores(attemptId, scores, { status: { in: ['SUBMITTED', 'EXPIRED'] } }, {});
  return done !== null;
}

/** Re-scores every finished attempt of a test. Returns how many changed. */
export async function rescoreTest(testId: string): Promise<number> {
  const attempts = await prisma.attempt.findMany({
    where: { testId, status: { in: ['SUBMITTED', 'EXPIRED'] } },
    select: { id: true, studentId: true },
  });
  let count = 0;
  for (const a of attempts) {
    if (await rescoreAttempt(a.id)) {
      count++;
      await invalidate(CACHE_KEYS.studentDashboard(a.studentId));
    }
  }
  await invalidate(CACHE_KEYS.analytics(testId));
  return count;
}

// ─── Expiry ───────────────────────────────────────────────────────────────────

type OpenAttempt = {
  id: string;
  studentId: string;
  testId: string;
  deadlineOverride: Date | null;
  test: { scheduledAt: Date; durationMinutes: number };
};

const openAttemptSelect = {
  id: true,
  studentId: true,
  testId: true,
  deadlineOverride: true,
  test: { select: { scheduledAt: true, durationMinutes: true } },
} as const;

// Closes, as EXPIRED, open attempts whose deadline (plus grace) has passed.
// Their time is recorded as the deadline itself, not whenever we noticed.
async function expireAttempts(open: OpenAttempt[]): Promise<number> {
  const now = Date.now();
  let closed = 0;
  const tests = new Set<string>();
  for (const a of open) {
    const deadline = attemptDeadline(a, a.test);
    if (!isPastGrace(deadline, now)) continue;
    if (await finalizeAttempt(a.id, 'EXPIRED', deadline)) {
      closed++;
      tests.add(a.testId);
      await invalidate(CACHE_KEYS.studentDashboard(a.studentId));
    }
  }
  for (const t of tests) await invalidate(CACHE_KEYS.analytics(t));
  return closed;
}

/** Every open attempt of one test that is past its deadline. */
export async function expireOverdueAttempts(testId: string): Promise<number> {
  const open = await prisma.attempt.findMany({
    where: { testId, status: 'IN_PROGRESS' },
    select: openAttemptSelect,
  });
  return expireAttempts(open);
}

/** Every open attempt of one student that is past its deadline. */
export async function expireStudentOverdueAttempts(studentId: string): Promise<number> {
  const open = await prisma.attempt.findMany({
    where: { studentId, status: 'IN_PROGRESS' },
    select: openAttemptSelect,
  });
  return expireAttempts(open);
}

/**
 * Every open attempt anywhere that is past its deadline. Run periodically so
 * a student who closed the app mid-test still gets a result, without anyone
 * having to open a page first.
 */
export async function sweepOverdueAttempts(): Promise<number> {
  const open = await prisma.attempt.findMany({
    where: { status: 'IN_PROGRESS' },
    select: openAttemptSelect,
  });
  return expireAttempts(open);
}

export function startOverdueAttemptSweeper(intervalMs = 60_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    sweepOverdueAttempts()
      .then((n) => n > 0 && logger.info('attempts.expired', { count: n }))
      .catch((err: unknown) =>
        logger.error('attempts.sweep_failed', { error: err instanceof Error ? err.message : String(err) }),
      )
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

// ─── Service Functions ────────────────────────────────────────────────────────

async function loadTest(testId: string): Promise<TestForAttempt | null> {
  return prisma.test.findUnique({
    where: { id: testId },
    include: { testQuestions: { orderBy: { position: 'asc' } } },
  });
}

/**
 * Starts the test, or — if this student already has it open — returns that
 * attempt. Safe to retry: a lost response, a double tap or a second device
 * all land in the same attempt instead of a "you have already started" dead end.
 */
export async function startAttempt(
  studentId: string,
  testId: string,
): Promise<AttemptWithDetailsDto> {
  const test = await loadTest(testId);
  if (!test) throw new NotFoundError('Test not found');

  // A student may only start a test scheduled into one of their batches, in
  // an institute they are enrolled in. Checked before anything else.
  const canAccess = await prisma.test.count({
    where: { id: testId, ...visibleTestWhere(studentId) },
  });
  if (canAccess === 0) {
    throw new ForbiddenError('You do not have access to this test');
  }

  const existing = await prisma.attempt.findUnique({
    where: { studentId_testId: { studentId, testId } },
  });
  if (existing) return resumeOrRefuse(existing, studentId);

  const resolvedStatus = resolveTestStatus(test);
  if (resolvedStatus === 'COMPLETED') {
    throw new UnprocessableError('This test has ended.');
  }
  if (resolvedStatus !== 'SCHEDULED') {
    throw new UnprocessableError('This test is not open for attempts');
  }
  if (Date.now() < test.scheduledAt.getTime()) {
    throw new UnprocessableError('This test has not started yet', {
      details: { startsAt: test.scheduledAt.toISOString() },
    });
  }
  if (test.testQuestions.length === 0) {
    throw new UnprocessableError('This test has no questions');
  }

  let attempt: AttemptRecord;
  try {
    attempt = await prisma.$transaction(async (tx) => {
      const created = await tx.attempt.create({ data: { studentId, testId } });
      await tx.response.createMany({
        data: test.testQuestions.map((tq) => ({ attemptId: created.id, testQuestionId: tq.id })),
      });
      return created;
    });
  } catch (err) {
    // Two starts raced past the check above: the loser resumes the winner's attempt.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const winner = await prisma.attempt.findUniqueOrThrow({
        where: { studentId_testId: { studentId, testId } },
      });
      return resumeOrRefuse(winner, studentId);
    }
    throw err;
  }

  await invalidate(CACHE_KEYS.studentDashboard(studentId), CACHE_KEYS.teacherTests(test.teacherId));
  return buildAttemptWithDetails(attempt, test, await prisma.response.findMany({ where: { attemptId: attempt.id } }));
}

async function resumeOrRefuse(existing: AttemptRecord, studentId: string): Promise<AttemptWithDetailsDto> {
  if (existing.status === 'IN_PROGRESS') return getAttempt(existing.id, studentId);
  throw new ConflictError('You have already submitted this test', {
    code: ATTEMPT_ERRORS.CLOSED,
    details: { attemptId: existing.id },
  });
}

export async function getAttempt(
  attemptId: string,
  studentId: string,
): Promise<AttemptWithDetailsDto> {
  let attempt = await requireAttemptOwner(attemptId, studentId);
  const test = await loadTest(attempt.testId);
  if (!test) throw new NotFoundError('Test not found');

  // Past this student's deadline (and the grace for answers in flight):
  // score and close it now, so the client goes straight to the result.
  const deadline = attemptDeadline(attempt, test);
  if (attempt.status === 'IN_PROGRESS' && isPastGrace(deadline)) {
    attempt =
      (await finalizeAttempt(attemptId, 'EXPIRED', deadline)) ??
      (await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } }));
    await invalidate(CACHE_KEYS.analytics(attempt.testId), CACHE_KEYS.studentDashboard(studentId));
  }

  const responses = await prisma.response.findMany({ where: { attemptId } });
  return buildAttemptWithDetails(attempt, test, responses);
}

export async function saveResponses(
  attemptId: string,
  studentId: string,
  data: SaveResponsesInput,
): Promise<ResponseDto[]> {
  const attempt = await requireAttemptOwner(attemptId, studentId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new UnprocessableError('This attempt is no longer active', { code: ATTEMPT_ERRORS.CLOSED });
  }

  const testMeta = await prisma.test.findUniqueOrThrow({
    where: { id: attempt.testId },
    select: { scheduledAt: true, durationMinutes: true },
  });
  if (isPastGrace(attemptDeadline(attempt, testMeta))) {
    throw new UnprocessableError('Test time has ended', { code: ATTEMPT_ERRORS.TIME_UP });
  }

  const now = new Date();
  await prisma.$transaction(
    data.responses.map((r) =>
      prisma.response.updateMany({
        // The attempt-status guard makes a save that races the submit a no-op
        // instead of changing an answer after scoring.
        where: { attemptId, testQuestionId: r.testQuestionId, attempt: { status: 'IN_PROGRESS' } },
        data: {
          selectedAnswerJson:
            r.selectedAnswerJson !== null
              ? (r.selectedAnswerJson as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          answeredAt: now,
          ...(r.markedForReview !== undefined && { markedForReview: r.markedForReview }),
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
  const testMeta = await prisma.test.findUniqueOrThrow({
    where: { id: attempt.testId },
    select: { scheduledAt: true, durationMinutes: true },
  });
  const deadline = attemptDeadline(attempt, testMeta);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new UnprocessableError('This attempt has already been submitted', { code: ATTEMPT_ERRORS.CLOSED });
  }

  // A submit arriving after the deadline (and its grace) is recorded as what
  // it is — an expiry at the deadline — not as an on-time submission.
  const late = isPastGrace(deadline);
  const finalAttempt = late
    ? await finalizeAttempt(attemptId, 'EXPIRED', deadline)
    : await finalizeAttempt(attemptId, 'SUBMITTED');
  if (!finalAttempt) {
    throw new UnprocessableError('This attempt has already been submitted', { code: ATTEMPT_ERRORS.CLOSED });
  }

  await invalidate(CACHE_KEYS.analytics(attempt.testId), CACHE_KEYS.studentDashboard(studentId));
  return toAttemptDto(finalAttempt, deadline);
}

// ─── Teacher: extra time / reopen ─────────────────────────────────────────────

/**
 * Gives one student more time. An open attempt gets `minutes` added to its
 * deadline (or to now, if that is later); a finished one is reopened with
 * `minutes` from now — the student's saved answers are kept, and the
 * attempt is re-scored when they submit again.
 */
export async function extendAttempt(
  teacherId: string,
  testId: string,
  attemptId: string,
  minutes: number,
): Promise<{ attemptId: string; status: 'IN_PROGRESS'; deadline: string }> {
  const attempt = await prisma.attempt.findFirst({
    where: { id: attemptId, testId },
    include: { test: { select: { teacherId: true, scheduledAt: true, durationMinutes: true } } },
  });
  if (!attempt) throw new NotFoundError('Attempt not found');
  if (attempt.test.teacherId !== teacherId) throw new ForbiddenError('You do not own this test');

  const now = Date.now();
  const current = attemptDeadline(attempt, attempt.test).getTime();
  const base = attempt.status === 'IN_PROGRESS' ? Math.max(current, now) : now;
  const deadline = new Date(base + minutes * 60_000);

  await prisma.$transaction([
    prisma.attempt.update({
      where: { id: attemptId },
      data: {
        deadlineOverride: deadline,
        status: 'IN_PROGRESS',
        submittedAt: null,
        score: null,
        correctCount: null,
        wrongCount: null,
        unattemptedCount: null,
      },
    }),
    prisma.response.updateMany({ where: { attemptId }, data: { isCorrect: null } }),
  ]);

  await invalidate(CACHE_KEYS.analytics(testId), CACHE_KEYS.studentDashboard(attempt.studentId));
  return { attemptId, status: 'IN_PROGRESS', deadline: deadline.toISOString() };
}

// ─── Attempt Review ───────────────────────────────────────────────────────────

export async function getAttemptReview(attemptId: string, studentId: string) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      test: {
        select: {
          id: true,
          name: true,
          scheduledAt: true,
          durationMinutes: true,
          marksCorrect: true,
          marksWrong: true,
          multiPartial: true,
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

  // Answers open only once nobody can still be writing this test — otherwise
  // a student who finished early could pass the answer key to the rest.
  const opensAt = reviewOpensAt(attempt.test, await latestOverride(attempt.test.id));
  if (Date.now() < opensAt.getTime()) {
    throw new UnprocessableError('Answers and solutions open when the test is over for everyone.', {
      code: ATTEMPT_ERRORS.REVIEW_LOCKED,
      details: { availableAt: opensAt.toISOString() },
    });
  }

  const scheme = schemeOf(attempt.test);
  const responseMap = new Map(attempt.responses.map((r) => [r.testQuestionId, r]));

  const questions = attempt.test.testQuestions.map((tq) => {
    const response = responseMap.get(tq.id) ?? null;
    const selected = (response?.selectedAnswerJson ?? null) as SelectedAnswer | null;
    const correct = tq.correctAnswerJson as unknown as CorrectAnswerSnapshot;
    const questionType = tq.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
    const options = [...(tq.optionsJson as unknown as TestOptionSnapshot[])]
      .sort((a, b) => a.position - b.position)
      .map((opt) => ({
        id: opt.id,
        position: opt.position,
        optionText: opt.optionText,
        optionImageUrl: opt.optionImageUrl,
        latexContent: opt.latexContent ?? null,
        isCorrect: correct.type === 'choice' ? correct.optionIds.includes(opt.id) : false,
        wasSelected: selected?.type === 'choice' ? selected.optionIds.includes(opt.id) : false,
      }));

    // Same rules as the score, so the review always agrees with it.
    const { isCorrect, points } = scoreResponse(questionType, selected, correct, scheme);
    const status: 'correct' | 'partial' | 'wrong' | 'skipped' =
      !isAttempted(selected) ? 'skipped' : isCorrect ? 'correct' : points > 0 ? 'partial' : 'wrong';

    return {
      id: tq.id,
      position: tq.position,
      questionText: tq.questionText,
      questionImageUrl: tq.questionImageUrl,
      latexContent: tq.latexContent,
      questionType,
      options,
      selectedAnswer: selected,
      correctAnswer: correct,
      status,
      points,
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
      maxScore: attempt.test.testQuestions.length * attempt.test.marksCorrect,
    },
    questions,
  };
}

// ─── Student Portal Queries ───────────────────────────────────────────────────

/**
 * Tests the student can start or continue: open tests in their batches, plus
 * any attempt a teacher reopened or extended past the test's own end.
 */
export async function listScheduledTests(studentId: string) {
  // Close anything of theirs that ran out, so statuses here are current.
  await expireStudentOverdueAttempts(studentId);

  const tests = await prisma.test.findMany({
    where: { status: 'SCHEDULED', ...visibleTestWhere(studentId) },
    include: {
      _count: { select: { testQuestions: true } },
      attempts: { where: { studentId }, select: { id: true, status: true, deadlineOverride: true } },
      batch: { select: { name: true, organisation: instituteRefSelect } },
    },
    orderBy: { scheduledAt: 'asc' },
  });

  return tests
    .map((t) => {
      const attempt = t.attempts[0] ?? null;
      const endsAt = attempt ? attemptDeadline(attempt, t) : testEndsAt(t);
      const open =
        resolveTestStatus(t) === 'SCHEDULED' ||
        (attempt?.status === 'IN_PROGRESS' && !isPastGrace(endsAt));
      return { t, attempt, endsAt, open };
    })
    .filter((x) => x.open)
    .map(({ t, attempt, endsAt }) => ({
      id: t.id,
      name: t.name,
      batchName: t.batch?.name ?? null,
      scheduledAt: t.scheduledAt.toISOString(),
      durationMinutes: t.durationMinutes,
      questionCount: t._count.testQuestions,
      attempted: !!attempt,
      attemptId: attempt?.id ?? null,
      attemptStatus: (attempt?.status ?? null) as 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED' | null,
      endsAt: endsAt.toISOString(),
      ...schemeOf(t),
      institute: toInstituteRef(t.batch?.organisation),
    }));
}

export async function getStudentDashboard(studentId: string) {
  // Outside the cache: an attempt that just ran out must show up as a result.
  await expireStudentOverdueAttempts(studentId);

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
                scheduledAt: true,
                durationMinutes: true,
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
        // Not started, or started and still open ("Continue").
        upcomingTests: upcomingTests.filter(
          (t) => t.attemptStatus === null || t.attemptStatus === 'IN_PROGRESS',
        ),
        recentAttempts: recentAttempts.map((a) => ({
          ...toAttemptDto(a, attemptDeadline(a, a.test)),
          testName: a.test.name,
          questionCount: a.test._count.testQuestions,
          institute: toInstituteRef(a.test.batch?.organisation),
        })),
        stats: { totalAttempts, averageScore },
      };
    },
  );
}
