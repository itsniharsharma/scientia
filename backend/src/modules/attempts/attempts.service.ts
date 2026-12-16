import { prisma } from '../../lib/prisma';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  UnprocessableError,
} from '../../shared/errors';
import { getCached, invalidate, CACHE_KEYS, TTL } from '../../shared/cache';
import { logger } from '../../shared/logger';
import { scoreResponse, isAttempted, computeSectionScores, type MarkingScheme } from './score.service';
import { attemptDeadline, isPastGrace, testEndsAt } from './attempt-window';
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
    isLate: a.isLate,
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
    section: tq.section,
  };
}

function buildAttemptWithDetails(
  attempt: AttemptRecord,
  test: TestForAttempt,
  savedResponses: Prisma.ResponseGetPayload<Record<string, never>>[],
): AttemptWithDetailsDto {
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
    // Once the test is over for the class (already true for a late attempt).
    reviewAvailableAt: testEndsAt(test).toISOString(),
    sections: attempt.status === 'IN_PROGRESS' ? [] : sectionScores(test, savedResponses),
  };
}

// Totals only, never the key itself: safe to send with the result.
function sectionScores(
  test: TestForAttempt,
  responses: Prisma.ResponseGetPayload<Record<string, never>>[],
) {
  if (!test.testQuestions.some((tq) => tq.section)) return [];
  const selected = new Map(responses.map((r) => [r.testQuestionId, r.selectedAnswerJson as SelectedAnswer | null]));
  return computeSectionScores(
    test.testQuestions.map((tq) => ({
      section: tq.section,
      questionType: tq.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
      selected: selected.get(tq.id) ?? null,
      correct: tq.correctAnswerJson as unknown as CorrectAnswerSnapshot,
    })),
    schemeOf(test),
  );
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

const emptyScores = (): AttemptScores => ({
  totalScore: 0, correctCount: 0, wrongCount: 0, unattemptedCount: 0, correctIds: [],
});

type ScoringRow = {
  id: string;
  attemptId: string;
  selected: SelectedAnswer | null;
  questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
  correct: CorrectAnswerSnapshot;
  marksCorrect: number;
  marksWrong: number;
  multiPartial: boolean;
};

/**
 * Scores attempts from their saved answers in one query, however many
 * attempts or questions. (It used to be two queries per attempt, run one
 * attempt after another, so re-scoring a class took seconds.)
 */
async function scoreAttempts(where: Prisma.Sql, attemptIds: string[] = []): Promise<Map<string, AttemptScores>> {
  const rows = await prisma.$queryRaw<ScoringRow[]>`
    SELECT r.id, r."attemptId", r."selectedAnswerJson" AS selected,
           q."questionType"::text AS "questionType", q."correctAnswerJson" AS correct,
           t."marksCorrect", t."marksWrong", t."multiPartial"
    FROM responses r
    JOIN test_questions q ON q.id = r."testQuestionId"
    JOIN attempts a ON a.id = r."attemptId"
    JOIN tests t ON t.id = a."testId"
    WHERE ${where}`;

  const byAttempt = new Map<string, AttemptScores>(attemptIds.map((id) => [id, emptyScores()]));
  for (const r of rows) {
    let scores = byAttempt.get(r.attemptId);
    if (!scores) byAttempt.set(r.attemptId, (scores = emptyScores()));
    const { isCorrect, points } = scoreResponse(r.questionType, r.selected, r.correct, schemeOf(r));
    scores.totalScore += points;
    if (isCorrect === null) scores.unattemptedCount++;
    else if (isCorrect) {
      scores.correctCount++;
      scores.correctIds.push(r.id);
    } else scores.wrongCount++;
  }
  return byAttempt;
}

interface ScoreWrite {
  attemptId: string;
  scores: AttemptScores;
  /** Closing the attempt: set together with the score. */
  close?: { status: 'SUBMITTED' | 'EXPIRED'; submittedAt: Date };
}

const WRITE_CHUNK = 500;

/**
 * Saves scores in ONE statement per 500 attempts: the attempts' totals and
 * every response's isCorrect. Only attempts still in one of `allowed`
 * statuses are written, so two racing writers (double-tap, a submit landing
 * as the window closes, the sweeper) can never both apply. Returns the
 * attempts actually written.
 */
async function writeScores(
  writes: ScoreWrite[],
  allowed: Array<'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED'>,
): Promise<AttemptRecord[]> {
  const written: AttemptRecord[] = [];
  for (let i = 0; i < writes.length; i += WRITE_CHUNK) {
    const chunk = writes.slice(i, i + WRITE_CHUNK);
    const now = new Date();
    const values = Prisma.join(
      chunk.map(
        (w) => Prisma.sql`(${w.attemptId}::text, ${w.scores.totalScore}::int, ${w.scores.correctCount}::int,
          ${w.scores.wrongCount}::int, ${w.scores.unattemptedCount}::int,
          ${w.close?.status ?? null}::"AttemptStatus", ${w.close?.submittedAt ?? null}::timestamp(3))`,
      ),
    );
    const correctIds = chunk.flatMap((w) => w.scores.correctIds);
    const rows = await prisma.$queryRaw<AttemptRecord[]>`
      WITH v(id, score, correct, wrong, unattempted, status, submitted) AS (VALUES ${values}),
      a AS (
        UPDATE attempts t SET
          score = v.score, "correctCount" = v.correct, "wrongCount" = v.wrong,
          "unattemptedCount" = v.unattempted,
          status = COALESCE(v.status, t.status),
          "submittedAt" = COALESCE(v.submitted, t."submittedAt"),
          "updatedAt" = ${now}::timestamp(3)
        FROM v
        WHERE t.id = v.id AND t.status::text = ANY(${allowed}::text[])
        RETURNING t.*
      ),
      r AS (
        -- Unattempted and wrong answers are both stored as false.
        UPDATE responses SET "isCorrect" = (id = ANY(${correctIds}::text[])), "updatedAt" = ${now}::timestamp(3)
        WHERE "attemptId" IN (SELECT id FROM a)
      )
      SELECT * FROM a`;
    written.push(...rows);
  }
  return written;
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
  const scores = await scoreAttempts(Prisma.sql`r."attemptId" = ${attemptId}`, [attemptId]);
  const [closed] = await writeScores(
    [{ attemptId, scores: scores.get(attemptId)!, close: { status, submittedAt } }],
    ['IN_PROGRESS'],
  );
  return closed ?? null;
}

/**
 * Re-scores every finished attempt of a test, e.g. after the teacher corrects
 * an answer key. Two statements for the whole class. Returns how many changed.
 */
export async function rescoreTest(testId: string): Promise<number> {
  const scores = await scoreAttempts(
    Prisma.sql`a."testId" = ${testId} AND a.status IN ('SUBMITTED', 'EXPIRED')`,
  );
  const written = await writeScores(
    [...scores].map(([attemptId, s]) => ({ attemptId, scores: s })),
    ['SUBMITTED', 'EXPIRED'],
  );
  await invalidate(CACHE_KEYS.analytics(testId), ...written.map((a) => CACHE_KEYS.studentDashboard(a.studentId)));
  return written.length;
}

// ─── Expiry ───────────────────────────────────────────────────────────────────

type OpenAttempt = {
  id: string;
  studentId: string;
  testId: string;
  startedAt: Date;
  isLate: boolean;
  test: { scheduledAt: Date; durationMinutes: number };
};

const openAttemptSelect = {
  id: true,
  studentId: true,
  testId: true,
  startedAt: true,
  isLate: true,
  test: { select: { scheduledAt: true, durationMinutes: true } },
} as const;

// Closes, as EXPIRED, open attempts whose deadline (plus grace) has passed —
// all of them in two statements. Their time is recorded as the deadline
// itself, not whenever we noticed.
export const expireOpenAttempts = (open: OpenAttempt[]) => expireAttempts(open);

async function expireAttempts(open: OpenAttempt[]): Promise<number> {
  const now = Date.now();
  const overdue = open.filter((a) => isPastGrace(attemptDeadline(a, a.test), now));
  if (overdue.length === 0) return 0;

  const ids = overdue.map((a) => a.id);
  const scores = await scoreAttempts(Prisma.sql`r."attemptId" = ANY(${ids}::text[])`, ids);
  const closed = await writeScores(
    overdue.map((a) => ({
      attemptId: a.id,
      scores: scores.get(a.id)!,
      close: { status: 'EXPIRED' as const, submittedAt: attemptDeadline(a, a.test) },
    })),
    ['IN_PROGRESS'],
  );
  await invalidate(
    ...new Set(closed.map((a) => CACHE_KEYS.analytics(a.testId))),
    ...closed.map((a) => CACHE_KEYS.studentDashboard(a.studentId)),
  );
  return closed.length;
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

/** The attempt, its test's window and its owner in one round trip. */
async function attemptWindow(attemptId: string) {
  const [row] = await prisma.$queryRaw<
    Array<{
      studentId: string;
      testId: string;
      status: string;
      startedAt: Date;
      isLate: boolean;
      scheduledAt: Date;
      durationMinutes: number;
    }>
  >`
    SELECT a."studentId", a."testId", a.status::text AS status, a."startedAt", a."isLate",
      t."scheduledAt", t."durationMinutes"
    FROM attempts a JOIN tests t ON t.id = a."testId"
    WHERE a.id = ${attemptId}`;
  return row ?? null;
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
  // Independent reads, so in parallel: one round trip instead of three.
  const [test, canAccess, existing] = await Promise.all([
    loadTest(testId),
    // A student may only start a test scheduled into one of their batches, in
    // an institute they are enrolled in.
    prisma.test.count({ where: { id: testId, ...visibleTestWhere(studentId) } }),
    prisma.attempt.findUnique({ where: { studentId_testId: { studentId, testId } } }),
  ]);
  if (!test) throw new NotFoundError('Test not found');
  if (canAccess === 0) {
    throw new ForbiddenError('You do not have access to this test');
  }
  if (existing) return resumeOrRefuse(existing, test, studentId);

  // Only a scheduled test can be written: not a draft, and not one the
  // teacher closed by hand (status COMPLETED), whatever its dates say.
  if (test.status !== 'SCHEDULED') {
    throw new UnprocessableError('This test is not open for attempts');
  }
  const now = Date.now();
  if (now < test.scheduledAt.getTime()) {
    throw new UnprocessableError('This test has not started yet', {
      details: { startsAt: test.scheduledAt.toISOString() },
    });
  }
  if (test.testQuestions.length === 0) {
    throw new UnprocessableError('This test has no questions');
  }
  // Over for the class: a student who missed it may still write it. That
  // attempt is timed from its own start and kept out of the class results.
  const isLate = now >= testEndsAt(test).getTime();

  let attempt: AttemptRecord;
  let responses: Prisma.ResponseGetPayload<Record<string, never>>[];
  let questionIds: string[];
  try {
    ({ attempt, responses, questionIds } = await prisma.$transaction(async (tx) => {
      // Holds off a teacher adding or removing questions until this attempt
      // exists (they lock the test FOR UPDATE, then see it has started), and
      // reads the questions under that lock: an answer slot for every one.
      await tx.$executeRaw`SELECT 1 FROM tests WHERE id = ${testId} FOR SHARE`;
      const ids = (
        await tx.testQuestion.findMany({ where: { testId }, select: { id: true }, orderBy: { position: 'asc' } })
      ).map((q) => q.id);
      const created = await tx.attempt.create({ data: { studentId, testId, isLate } });
      const rows = await tx.response.createManyAndReturn({
        data: ids.map((testQuestionId) => ({ attemptId: created.id, testQuestionId })),
      });
      return { attempt: created, responses: rows, questionIds: ids };
    }));
  } catch (err) {
    // Two starts raced past the check above: the loser resumes the winner's attempt.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const winner = await prisma.attempt.findUniqueOrThrow({
        where: { studentId_testId: { studentId, testId } },
      });
      return resumeOrRefuse(winner, test, studentId);
    }
    throw err;
  }

  // A teacher changed the questions between our first read and the lock:
  // send the questions the attempt was actually created with.
  const sameQuestions =
    questionIds.length === test.testQuestions.length && questionIds.every((id, i) => id === test.testQuestions[i].id);
  const finalTest = sameQuestions ? test : (await loadTest(testId))!;

  await invalidate(CACHE_KEYS.studentDashboard(studentId), CACHE_KEYS.teacherTests(test.teacherId));
  return buildAttemptWithDetails(attempt, finalTest, responses);
}

async function resumeOrRefuse(
  existing: AttemptRecord,
  test: TestForAttempt,
  studentId: string,
): Promise<AttemptWithDetailsDto> {
  // The test is already loaded: no need to read it again.
  if (existing.status === 'IN_PROGRESS') return openAttempt(existing, test, studentId);
  throw new ConflictError('You have already submitted this test', {
    code: ATTEMPT_ERRORS.CLOSED,
    details: { attemptId: existing.id },
  });
}

export async function getAttempt(
  attemptId: string,
  studentId: string,
): Promise<AttemptWithDetailsDto> {
  const attempt = await requireAttemptOwner(attemptId, studentId);
  const test = await loadTest(attempt.testId);
  if (!test) throw new NotFoundError('Test not found');
  return openAttempt(attempt, test, studentId);
}

async function openAttempt(
  attempt: AttemptRecord,
  test: TestForAttempt,
  studentId: string,
): Promise<AttemptWithDetailsDto> {
  // Past this student's deadline (and the grace for answers in flight):
  // score and close it now, so the client goes straight to the result.
  const deadline = attemptDeadline(attempt, test);
  if (attempt.status === 'IN_PROGRESS' && isPastGrace(deadline)) {
    attempt =
      (await finalizeAttempt(attempt.id, 'EXPIRED', deadline)) ??
      (await prisma.attempt.findUniqueOrThrow({ where: { id: attempt.id } }));
    await invalidate(CACHE_KEYS.analytics(attempt.testId), CACHE_KEYS.studentDashboard(studentId));
  }

  const responses = await prisma.response.findMany({ where: { attemptId: attempt.id } });
  return buildAttemptWithDetails(attempt, test, responses);
}

type ResponseRow = Prisma.ResponseGetPayload<Record<string, never>>;

export async function saveResponses(
  attemptId: string,
  studentId: string,
  data: SaveResponsesInput,
): Promise<ResponseDto[]> {
  const attempt = await attemptWindow(attemptId);
  if (!attempt) throw new NotFoundError('Attempt not found');
  if (attempt.studentId !== studentId) throw new ForbiddenError('This is not your attempt');
  if (attempt.status !== 'IN_PROGRESS') {
    throw new UnprocessableError('This attempt is no longer active', { code: ATTEMPT_ERRORS.CLOSED });
  }
  if (isPastGrace(attemptDeadline(attempt, attempt))) {
    throw new UnprocessableError('Test time has ended', { code: ATTEMPT_ERRORS.TIME_UP });
  }
  if (data.responses.length === 0) return [];

  // Every answer in ONE statement that also returns the saved rows. It used to
  // be one UPDATE per answer plus a re-read, in sequence.
  const now = new Date();
  const values = Prisma.join(
    data.responses.map(
      (r) => Prisma.sql`(${r.testQuestionId}::text, ${JSON.stringify(r.selectedAnswerJson ?? null)}::jsonb,
        ${r.markedForReview ?? null}::boolean)`,
    ),
  );
  const rows = await prisma.$queryRaw<ResponseRow[]>`
    UPDATE responses r SET
      "selectedAnswerJson" = v.answer,
      "answeredAt" = ${now}::timestamp(3),
      "markedForReview" = COALESCE(v.marked, r."markedForReview"),
      "updatedAt" = ${now}::timestamp(3)
    FROM (VALUES ${values}) AS v(question, answer, marked)
    WHERE r."attemptId" = ${attemptId} AND r."testQuestionId" = v.question
      -- A save racing the submit is a no-op instead of changing an answer after scoring.
      AND EXISTS (SELECT 1 FROM attempts a WHERE a.id = ${attemptId} AND a.status = 'IN_PROGRESS')
    RETURNING r.*`;
  return rows.map(toResponseDto);
}

export async function submitAttempt(
  attemptId: string,
  studentId: string,
): Promise<AttemptDto> {
  const attempt = await attemptWindow(attemptId);
  if (!attempt) throw new NotFoundError('Attempt not found');
  if (attempt.studentId !== studentId) throw new ForbiddenError('This is not your attempt');
  const deadline = attemptDeadline(attempt, attempt);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new UnprocessableError('This attempt has already been submitted', { code: ATTEMPT_ERRORS.CLOSED });
  }

  // A submit arriving after the deadline (and its grace) is recorded as what
  // it is — an expiry at the deadline — not as an on-time submission.
  const overdue = isPastGrace(deadline);
  const finalAttempt = overdue
    ? await finalizeAttempt(attemptId, 'EXPIRED', deadline)
    : await finalizeAttempt(attemptId, 'SUBMITTED');
  if (!finalAttempt) {
    throw new UnprocessableError('This attempt has already been submitted', { code: ATTEMPT_ERRORS.CLOSED });
  }

  await invalidate(CACHE_KEYS.analytics(attempt.testId), CACHE_KEYS.studentDashboard(studentId));
  return toAttemptDto(finalAttempt, deadline);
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
  const opensAt = testEndsAt(attempt.test);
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
      section: tq.section,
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
 * Tests the student can start or continue: open tests in their batches, an
 * attempt still inside the grace for answers in flight, and tests they
 * missed (over for the class, never started), which they may still write late.
 */
export async function listScheduledTests(studentId: string) {
  // Close anything of theirs that ran out, so statuses here are current.
  await expireStudentOverdueAttempts(studentId);
  return scheduledTests(studentId);
}

/**
 * Longer than any test runs (the longest allowed is 480 minutes). A test that
 * started before this can no longer be open, so it is only worth loading if
 * the student never started it (missed) or is still writing it (late).
 */
const OPEN_LOOKBACK_MS = 24 * 60 * 60_000;

async function scheduledTests(studentId: string) {
  const now = Date.now();
  const tests = await prisma.test.findMany({
    where: {
      status: 'SCHEDULED',
      ...visibleTestWhere(studentId),
      // Skips the student's long-finished tests in the database, instead of
      // loading their whole history on every visit and dropping it here.
      OR: [
        { scheduledAt: { gt: new Date(now - OPEN_LOOKBACK_MS) } },
        { attempts: { none: { studentId } } },
        { attempts: { some: { studentId, status: 'IN_PROGRESS' } } },
      ],
    },
    include: {
      _count: { select: { testQuestions: true } },
      attempts: { where: { studentId }, select: { id: true, status: true, startedAt: true, isLate: true } },
      batch: { select: { name: true, organisation: instituteRefSelect } },
    },
    orderBy: { scheduledAt: 'asc' },
  });

  return tests
    .map((t) => {
      const attempt = t.attempts[0] ?? null;
      const ended = now >= testEndsAt(t).getTime();
      // This student's own deadline once they have started (a late attempt
      // runs the full duration from its start); the test's end before that.
      const endsAt = attempt ? attemptDeadline(attempt, t) : testEndsAt(t);
      const shown =
        !ended || // coming up or live
        attempt === null || // missed: can still be written late
        (attempt.status === 'IN_PROGRESS' && !isPastGrace(endsAt, now)); // still writing
      return { t, attempt, endsAt, missed: ended && (attempt === null || attempt.isLate), shown };
    })
    .filter((x) => x.shown)
    .map(({ t, attempt, endsAt, missed }) => ({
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
      missed,
      ...schemeOf(t),
      institute: toInstituteRef(t.batch?.organisation),
    }));
}

/** How many missed tests the dashboard lists (the Tests page has them all). */
const DASHBOARD_MISSED = 4;

export async function getStudentDashboard(studentId: string) {
  // Outside the cache: an attempt that just ran out must show up as a result.
  await expireStudentOverdueAttempts(studentId);

  return getCached(
    CACHE_KEYS.studentDashboard(studentId),
    TTL.STUDENT_DASHBOARD,
    async () => {
      const [tests, recentAttempts, statGroups] = await Promise.all([
        // Expiry already ran above: not a second time here.
        scheduledTests(studentId),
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
        // Late attempts count as written, but not toward the average: the
        // answers were already out when they were taken.
        prisma.attempt.groupBy({
          by: ['isLate'],
          where: { ...visibleAttemptWhere(studentId), status: { in: ['SUBMITTED', 'EXPIRED'] } },
          _count: { id: true },
          _avg: { score: true },
        }),
      ]);

      const totalAttempts = statGroups.reduce((n, g) => n + g._count.id, 0);
      const onTimeAvg = statGroups.find((g) => !g.isLate)?._avg.score ?? null;
      const averageScore = onTimeAvg !== null ? Math.round(onTimeAvg) : null;
      // Over for the class and never started; most recently missed first.
      const missed = tests.filter((t) => t.missed && t.attemptStatus === null).reverse();

      return {
        // Not started, or started and still open ("Continue"), late ones included.
        upcomingTests: tests.filter(
          (t) => t.attemptStatus === 'IN_PROGRESS' || (t.attemptStatus === null && !t.missed),
        ),
        missedTests: missed.slice(0, DASHBOARD_MISSED),
        missedCount: missed.length,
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
