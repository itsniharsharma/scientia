import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'crypto';
import { prisma } from '../../lib/prisma';
import { RUN_ID } from './helpers';
import { createTestQuestion, reorderTestQuestions, addPictureQuestions } from '../../modules/tests/tests.service';
import { pictureQuestionContent } from '../../modules/papers/paper-file';
import { startAttempt, saveResponses, submitAttempt, rescoreTest } from '../../modules/attempts/attempts.service';

const skipIfNoDb = !process.env.DATABASE_URL ? it.skip : it;
const hasDb = !!process.env.DATABASE_URL;

// Calls the services directly: these are about what the database does when
// requests overlap, not about HTTP.
describe('Editing a test while students start it', () => {
  let teacherId: string;
  let studentId: string;
  let organisationId: string;
  let batchId: string;
  let subjectId: string;
  const testIds: string[] = [];

  const option = (text: string, isCorrect: boolean, position: number) => ({
    id: randomUUID(), position, optionText: text, optionImageUrl: null, isCorrect,
  });
  async function makeTest(count: number, status: 'DRAFT' | 'SCHEDULED') {
    const test = await prisma.test.create({
      data: {
        name: `${RUN_ID}edit${testIds.length}`, teacherId, subjectId, batchId, durationMinutes: 60, status,
        scheduledAt: new Date(Date.now() - 60_000),
        testQuestions: {
          create: Array.from({ length: count }, (_, i) => {
            const opts = [option('right', true, 1), option('wrong', false, 2)];
            return {
              position: i + 1, questionType: 'SINGLE_CHOICE' as const, questionText: `Q${i + 1}`,
              optionsJson: opts, correctAnswerJson: { type: 'choice', optionIds: [opts[0].id] },
            };
          }),
        },
      },
    });
    testIds.push(test.id);
    return test;
  }
  const newQuestion = {
    questionType: 'SINGLE_CHOICE', questionText: 'added', publishToQuestionBank: false,
    options: [{ position: 1, optionText: 'a', isCorrect: true }, { position: 2, optionText: 'b', isCorrect: false }],
  } as never;

  beforeAll(async () => {
    if (!hasDb) return;
    const org = await prisma.organisation.create({ data: { name: `${RUN_ID}edit`, normalizedName: `${RUN_ID}edit`, slug: `${RUN_ID}edit` } });
    organisationId = org.id;
    teacherId = (await prisma.teacher.create({ data: { username: `${RUN_ID}editT`, password: 'x' } })).id;
    studentId = (await prisma.student.create({
      data: { username: `${RUN_ID}editS`, fullName: 'S', phone: `9${Date.now()}`.slice(0, 12), password: 'x' },
    })).id;
    await prisma.teacherOrganisation.create({ data: { teacherId, organisationId } });
    await prisma.studentOrganisation.create({ data: { studentId, organisationId } });
    batchId = (await prisma.batch.create({ data: { name: `${RUN_ID}edit`, teacherId, organisationId } })).id;
    await prisma.batchStudent.create({ data: { batchId, studentId } });
    subjectId = (await prisma.subject.create({ data: { name: `${RUN_ID}editsubject` } })).id;
  });

  afterAll(async () => {
    if (!hasDb) return;
    await prisma.attempt.deleteMany({ where: { testId: { in: testIds } } });
    await prisma.test.deleteMany({ where: { id: { in: testIds } } });
    await prisma.batch.deleteMany({ where: { id: batchId } });
    await prisma.studentOrganisation.deleteMany({ where: { organisationId } });
    await prisma.teacherOrganisation.deleteMany({ where: { organisationId } });
    await prisma.organisation.deleteMany({ where: { id: organisationId } });
    await prisma.student.deleteMany({ where: { id: studentId } });
    await prisma.teacher.deleteMany({ where: { id: teacherId } });
    await prisma.subject.deleteMany({ where: { id: subjectId } });
  });

  skipIfNoDb('reordering swaps questions (it used to fail on the unique position every time)', async () => {
    const test = await makeTest(3, 'DRAFT');
    const qs = await prisma.testQuestion.findMany({ where: { testId: test.id }, orderBy: { position: 'asc' } });
    await reorderTestQuestions(test.id, teacherId, {
      order: [{ id: qs[0].id, position: 3 }, { id: qs[1].id, position: 1 }, { id: qs[2].id, position: 2 }],
    });
    const after = await prisma.testQuestion.findMany({ where: { testId: test.id }, orderBy: { position: 'asc' } });
    expect(after.map((q) => q.questionText)).toEqual(['Q2', 'Q3', 'Q1']);
  });

  skipIfNoDb('two quick "add question" clicks both land, at the next two positions', async () => {
    const test = await makeTest(2, 'DRAFT');
    await Promise.all([createTestQuestion(test.id, teacherId, newQuestion), createTestQuestion(test.id, teacherId, newQuestion)]);
    const positions = (await prisma.testQuestion.findMany({ where: { testId: test.id }, orderBy: { position: 'asc' } }))
      .map((q) => q.position);
    expect(positions).toEqual([1, 2, 3, 4]);
  });

  skipIfNoDb('a question added as a student starts: either refused, or the student gets an answer slot for it', async () => {
    const test = await makeTest(3, 'SCHEDULED');
    const [start, add] = await Promise.allSettled([
      startAttempt(studentId, test.id),
      createTestQuestion(test.id, teacherId, newQuestion),
    ]);
    expect(start.status).toBe('fulfilled');
    const attempt = (start as PromiseFulfilledResult<Awaited<ReturnType<typeof startAttempt>>>).value;
    const questions = await prisma.testQuestion.count({ where: { testId: test.id } });
    const slots = await prisma.response.count({ where: { attemptId: attempt.id } });
    // Never a question the student cannot answer.
    expect(slots).toBe(questions);
    expect(attempt.questions).toHaveLength(questions);
    if (add.status === 'rejected') expect(questions).toBe(3);
  });

  skipIfNoDb('photo questions from Telegram go after the last question, all together, and score like any other', async () => {
    const test = await makeTest(3, 'SCHEDULED');
    // A deleted question leaves a gap in positions; numbers still follow on.
    await prisma.testQuestion.deleteMany({ where: { testId: test.id, position: 2 } });
    const photo = (type: 'SINGLE' | 'MULTI' | 'INTEGER', answer: string, n: number) => ({
      ...pictureQuestionContent(type, answer, randomUUID), imageUrl: `https://img/${n}.webp`, section: 'Chemistry',
    });

    const numbers = await addPictureQuestions(test.id, teacherId, [photo('SINGLE', 'B', 1), photo('MULTI', 'CD', 2), photo('INTEGER', '23', 3)]);
    expect(numbers).toEqual({ first: 3, last: 5, total: 5 });
    const added = await prisma.testQuestion.findMany({ where: { testId: test.id, position: { gt: 3 } }, orderBy: { position: 'asc' } });
    expect(added.map((q) => [q.position, q.questionType, q.questionImageUrl, q.section])).toEqual([
      [4, 'SINGLE_CHOICE', 'https://img/1.webp', 'Chemistry'],
      [5, 'MULTI_CHOICE', 'https://img/2.webp', 'Chemistry'],
      [6, 'INTEGER', 'https://img/3.webp', 'Chemistry'],
    ]);

    // A student answering the multi and integer questions right gets full marks for them.
    const attempt = await startAttempt(studentId, test.id);
    const multi = attempt.questions.find((q) => q.questionType === 'MULTI_CHOICE')!;
    const integer = attempt.questions.find((q) => q.questionType === 'INTEGER')!;
    await saveResponses(attempt.id, studentId, {
      responses: [
        { testQuestionId: multi.id, selectedAnswerJson: { type: 'choice', optionIds: multi.optionsJson.slice(2, 4).map((o) => o.id) } },
        { testQuestionId: integer.id, selectedAnswerJson: { type: 'integer', value: 23 } },
      ],
    });
    expect(await submitAttempt(attempt.id, studentId)).toMatchObject({ correctCount: 2, wrongCount: 0 });

    // Started: nothing more can be added.
    await expect(addPictureQuestions(test.id, teacherId, [photo('SINGLE', 'A', 4)])).rejects.toThrow(/already started/);
    expect(await prisma.testQuestion.count({ where: { testId: test.id } })).toBe(5);
  });

  skipIfNoDb('autosave writes and returns every answer in one go, and nothing after submit', async () => {
    const test = await makeTest(4, 'SCHEDULED');
    await prisma.attempt.deleteMany({ where: { studentId, testId: test.id } });
    const attempt = await startAttempt(studentId, test.id);
    const pick = (i: number, k: number) => ({
      testQuestionId: attempt.questions[i].id,
      selectedAnswerJson: { type: 'choice' as const, optionIds: [attempt.questions[i].optionsJson[k].id] },
    });
    const saved = await saveResponses(attempt.id, studentId, {
      responses: [pick(0, 0), pick(1, 1), { ...pick(2, 0), markedForReview: true }, { testQuestionId: attempt.questions[3].id, selectedAnswerJson: null }],
    });
    expect(saved).toHaveLength(4);
    expect(saved.find((r) => r.testQuestionId === attempt.questions[2].id)?.markedForReview).toBe(true);
    expect(saved.find((r) => r.testQuestionId === attempt.questions[3].id)?.selectedAnswerJson).toBeNull();

    const result = await submitAttempt(attempt.id, studentId);
    expect(result).toMatchObject({ status: 'SUBMITTED', score: 2 * 4 - 1, correctCount: 2, wrongCount: 1, unattemptedCount: 1 });
    const stored = await prisma.response.findMany({ where: { attemptId: attempt.id } });
    expect(stored.filter((r) => r.isCorrect).length).toBe(2);
    // A save landing after the submit is refused.
    await expect(saveResponses(attempt.id, studentId, { responses: [pick(1, 0)] })).rejects.toThrow();

    // Re-scoring the whole test gives the same result.
    expect(await rescoreTest(test.id)).toBe(1);
    expect(await prisma.attempt.findUnique({ where: { id: attempt.id } })).toMatchObject({ score: 7, correctCount: 2 });
  });
});
