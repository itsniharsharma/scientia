// Exam reliability, end to end through the real API and Postgres: the
// answer key never reaches a student during the exam, Start is safe to
// repeat, the server enforces the time window, answers stay hidden until
// everyone has finished, teachers can give extra time, a live test can't be
// changed under the students, and answer-key fixes re-score everyone.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { prisma } from '../../lib/prisma';
import { sweepOverdueAttempts } from '../../modules/attempts/attempts.service';
import { RUN_ID, cleanupTestUsers, registerTestOrganisation, registerTestTeacher } from './helpers';

const skipIfNoDb = !process.env.DATABASE_URL ? it.skip : it;
const hasDb = !!process.env.DATABASE_URL;

const OPT_A = '11111111-1111-4111-8111-111111111111';
const OPT_B = '22222222-2222-4222-8222-222222222222';
const OPT_C = '33333333-3333-4333-8333-333333333333';

let seq = 0;
async function newStudent() {
  seq += 1;
  const username = `${RUN_ID}ex${seq}`;
  const res = await request(app).post('/auth/student/register').send({
    firstName: 'Stu',
    lastName: 'Exam',
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `${username}@example.test`,
    username,
    password: 'TestPass123!',
  });
  if (res.status !== 201) throw new Error(`student register failed: ${JSON.stringify(res.body)}`);
  return { id: res.body.user.id as string, username, cookie: (res.headers['set-cookie'] as unknown as string[])[0] };
}

const subjectName = `${RUN_ID}examsubject`;
let subjectId: string;
const createdTestIds: string[] = [];
let teacher: { id: string; cookie: string };
let batchId: string;
let orgId: string;

/** Q1 single choice (A correct), Q2 multi choice (A+C correct), Q3 integer (42). */
async function createTest(opts: { startedMinutesAgo: number; durationMinutes: number; multiPartial?: boolean }) {
  const test = await prisma.test.create({
    data: {
      name: `${RUN_ID}exam${createdTestIds.length}`,
      teacherId: teacher.id,
      subjectId,
      batchId,
      durationMinutes: opts.durationMinutes,
      scheduledAt: new Date(Date.now() - opts.startedMinutesAgo * 60_000),
      status: 'SCHEDULED',
      multiPartial: opts.multiPartial ?? false,
      testQuestions: {
        create: [
          {
            position: 1,
            questionType: 'SINGLE_CHOICE' as const,
            questionText: 'Q1',
            optionsJson: [
              { id: OPT_A, position: 1, optionText: 'A', optionImageUrl: null, isCorrect: true },
              { id: OPT_B, position: 2, optionText: 'B', optionImageUrl: null, isCorrect: false },
            ],
            correctAnswerJson: { type: 'choice', optionIds: [OPT_A] },
          },
          {
            position: 2,
            questionType: 'MULTI_CHOICE' as const,
            questionText: 'Q2',
            optionsJson: [
              { id: OPT_A, position: 1, optionText: 'A', optionImageUrl: null, isCorrect: true },
              { id: OPT_B, position: 2, optionText: 'B', optionImageUrl: null, isCorrect: false },
              { id: OPT_C, position: 3, optionText: 'C', optionImageUrl: null, isCorrect: true },
            ],
            correctAnswerJson: { type: 'choice', optionIds: [OPT_A, OPT_C] },
          },
          {
            position: 3,
            questionType: 'INTEGER' as const,
            questionText: 'Q3',
            optionsJson: [],
            correctAnswerJson: { type: 'integer', value: 42 },
          },
        ],
      },
    },
    include: { testQuestions: { orderBy: { position: 'asc' } } },
  });
  createdTestIds.push(test.id);
  return test;
}

async function enrolledStudent() {
  const s = await newStudent();
  await request(app).put(`/student/institutes/${orgId}/membership`).set('Cookie', s.cookie);
  const add = await request(app).post(`/teacher/batches/${batchId}/students`).set('Cookie', teacher.cookie).send({ username: s.username });
  if (add.status !== 201) throw new Error(`add to batch failed: ${JSON.stringify(add.body)}`);
  return s;
}

const start = (cookie: string, testId: string) => request(app).post('/attempts').set('Cookie', cookie).send({ testId });
const save = (cookie: string, attemptId: string, responses: unknown[]) =>
  request(app).put(`/attempts/${attemptId}/responses`).set('Cookie', cookie).send({ responses });
const submit = (cookie: string, attemptId: string) => request(app).post(`/attempts/${attemptId}/submit`).set('Cookie', cookie);

describe('Exam reliability', () => {
  beforeAll(async () => {
    if (!hasDb) return;
    subjectId = (await prisma.subject.create({ data: { name: subjectName } })).id;
    const org = await registerTestOrganisation('exam');
    orgId = org.id;
    teacher = await registerTestTeacher(org.id);
    const b = await request(app).post('/teacher/batches').set('Cookie', teacher.cookie).send({ name: `${RUN_ID}examBatch`, organisationId: org.id });
    if (b.status !== 201) throw new Error(`batch create failed: ${JSON.stringify(b.body)}`);
    batchId = b.body.id;
  });

  afterAll(async () => {
    if (!hasDb) return;
    await prisma.attempt.deleteMany({ where: { testId: { in: createdTestIds } } });
    await prisma.test.deleteMany({ where: { id: { in: createdTestIds } } });
    await cleanupTestUsers();
    await prisma.subject.deleteMany({ where: { name: subjectName } });
    await prisma.$disconnect();
  });

  skipIfNoDb('never sends the answer key during the exam, and gives the student the server clock and deadline', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const res = await start(s.cookie, test.id);
    expect(res.status).toBe(201);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('correctAnswerJson');
    expect(JSON.stringify(res.body.questions)).not.toContain('isCorrect');
    expect(res.body.responses.every((r: { isCorrect: unknown }) => r.isCorrect === null)).toBe(true);
    expect(Date.parse(res.body.deadline)).toBe(test.scheduledAt.getTime() + 60 * 60_000);
    expect(typeof res.body.serverNow).toBe('string');
    const again = await request(app).get(`/attempts/${res.body.id}`).set('Cookie', s.cookie);
    expect(JSON.stringify(again.body)).not.toContain('correctAnswerJson');
  });

  skipIfNoDb('Start is safe to repeat (double tap / two tabs) and resumes the same attempt', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const [a, b] = await Promise.all([start(s.cookie, test.id), start(s.cookie, test.id)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.id).toBe(b.body.id);
    expect(await prisma.attempt.count({ where: { testId: test.id, studentId: s.id } })).toBe(1);

    expect((await submit(s.cookie, a.body.id)).status).toBe(200);
    const after = await start(s.cookie, test.id);
    expect(after.status).toBe(409);
    expect(after.body.code).toBe('ATTEMPT_CLOSED');
    expect(after.body.details.attemptId).toBe(a.body.id);
  });

  skipIfNoDb('a late joiner gets only the time left in the window', async () => {
    const test = await createTest({ startedMinutesAgo: 50, durationMinutes: 60 });
    const s = await enrolledStudent();
    const res = await start(s.cookie, test.id);
    const left = Date.parse(res.body.deadline) - Date.now();
    expect(left).toBeGreaterThan(9 * 60_000);
    expect(left).toBeLessThanOrEqual(10 * 60_000);
  });

  skipIfNoDb('keeps the marked-for-review flag on the server, and rejects saves after the deadline', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    const q1 = test.testQuestions[0].id;
    expect((await save(s.cookie, attemptId, [{ testQuestionId: q1, selectedAnswerJson: { type: 'choice', optionIds: [OPT_A] }, markedForReview: true }])).status).toBe(200);
    const got = await request(app).get(`/attempts/${attemptId}`).set('Cookie', s.cookie);
    expect(got.body.responses.find((r: { testQuestionId: string }) => r.testQuestionId === q1).markedForReview).toBe(true);

    // The window closes (past the grace period).
    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: new Date(Date.now() - 61 * 60_000) } });
    const late = await save(s.cookie, attemptId, [{ testQuestionId: q1, selectedAnswerJson: { type: 'choice', optionIds: [OPT_B] } }]);
    expect(late.status).toBe(422);
    expect(['TIME_UP', 'ATTEMPT_CLOSED']).toContain(late.body.code);
  });

  skipIfNoDb('a submit after the deadline is recorded as time-up at the deadline, with the saved answers scored', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    await save(s.cookie, attemptId, [{ testQuestionId: test.testQuestions[0].id, selectedAnswerJson: { type: 'choice', optionIds: [OPT_A] } }]);
    const movedStart = new Date(Date.now() - 61 * 60_000);
    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: movedStart } });
    const res = await submit(s.cookie, attemptId);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('EXPIRED');
    expect(res.body.score).toBe(4);
    const row = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row.submittedAt!.getTime()).toBe(movedStart.getTime() + 60 * 60_000);
  });

  skipIfNoDb('an abandoned attempt is closed and scored by the sweeper', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    await save(s.cookie, attemptId, [{ testQuestionId: test.testQuestions[2].id, selectedAnswerJson: { type: 'integer', value: 42 } }]);
    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: new Date(Date.now() - 62 * 60_000) } });
    expect(await sweepOverdueAttempts()).toBeGreaterThanOrEqual(1);
    const row = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row.status).toBe('EXPIRED');
    expect(row.score).toBe(4);
  });

  skipIfNoDb('answers stay hidden until the window ends for everyone', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    await submit(s.cookie, attemptId);
    const locked = await request(app).get(`/attempts/${attemptId}/review`).set('Cookie', s.cookie);
    expect(locked.status).toBe(422);
    expect(locked.body.code).toBe('REVIEW_LOCKED');
    expect(Date.parse(locked.body.details.availableAt)).toBe(test.scheduledAt.getTime() + 60 * 60_000);

    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: new Date(Date.now() - 61 * 60_000) } });
    const open = await request(app).get(`/attempts/${attemptId}/review`).set('Cookie', s.cookie);
    expect(open.status).toBe(200);
    expect(open.body.attempt.maxScore).toBe(12);
  });

  skipIfNoDb('partial marking on multi-correct, using the test\'s scheme', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60, multiPartial: true });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    await save(s.cookie, attemptId, [{ testQuestionId: test.testQuestions[1].id, selectedAnswerJson: { type: 'choice', optionIds: [OPT_A] } }]);
    const res = await submit(s.cookie, attemptId);
    expect(res.body.score).toBe(1);
  });

  skipIfNoDb('a teacher can give extra time, and reopen a finished attempt', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    await submit(s.cookie, attemptId);

    const analytics = await request(app).get(`/tests/${test.id}/analytics`).set('Cookie', teacher.cookie);
    expect(analytics.body.students[0].attemptId).toBe(attemptId);

    const ext = await request(app).post(`/tests/${test.id}/attempts/${attemptId}/extend`).set('Cookie', teacher.cookie).send({ minutes: 15 });
    expect(ext.status).toBe(200);
    const row = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row.status).toBe('IN_PROGRESS');
    expect(row.deadlineOverride!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);

    // The window has closed for everyone else, but this student can still save.
    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: new Date(Date.now() - 61 * 60_000) } });
    expect((await save(s.cookie, attemptId, [{ testQuestionId: test.testQuestions[0].id, selectedAnswerJson: { type: 'choice', optionIds: [OPT_A] } }])).status).toBe(200);
    const done = await submit(s.cookie, attemptId);
    expect(done.body.status).toBe('SUBMITTED');
    expect(done.body.score).toBe(4);

    // Another teacher's student cannot be extended by an outsider.
    const other = await registerTestTeacher(orgId);
    expect((await request(app).post(`/tests/${test.id}/attempts/${attemptId}/extend`).set('Cookie', other.cookie).send({ minutes: 5 })).status).toBe(403);
  });

  skipIfNoDb('a started test cannot be rescheduled or have questions removed; answer-key fixes re-score everyone', async () => {
    const test = await createTest({ startedMinutesAgo: 1, durationMinutes: 60 });
    const s = await enrolledStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    await save(s.cookie, attemptId, [{ testQuestionId: test.testQuestions[0].id, selectedAnswerJson: { type: 'choice', optionIds: [OPT_B] } }]);
    expect((await submit(s.cookie, attemptId)).body.score).toBe(-1);

    const move = await request(app).patch(`/tests/${test.id}`).set('Cookie', teacher.cookie).send({ scheduledAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(move.status).toBe(422);
    expect(move.body.code).toBe('TEST_LOCKED');
    expect((await request(app).patch(`/tests/${test.id}`).set('Cookie', teacher.cookie).send({ name: `${RUN_ID}renamed` })).status).toBe(200);

    const del = await request(app).delete(`/tests/${test.id}/questions/${test.testQuestions[0].id}`).set('Cookie', teacher.cookie);
    expect(del.status).toBe(422);
    expect(await prisma.response.count({ where: { attemptId } })).toBe(3);

    // The key was wrong: B is the right answer. The student's score follows.
    const fixed = await request(app).patch(`/tests/${test.id}/questions/${test.testQuestions[0].id}`).set('Cookie', teacher.cookie).send({
      optionsJson: [
        { id: OPT_A, position: 1, optionText: 'A', optionImageUrl: null, isCorrect: false },
        { id: OPT_B, position: 2, optionText: 'B', optionImageUrl: null, isCorrect: true },
      ],
    });
    expect(fixed.status).toBe(200);
    const row = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row.score).toBe(4);

    // Integer key fix as well.
    const q3 = test.testQuestions[2].id;
    expect((await request(app).patch(`/tests/${test.id}/questions/${q3}`).set('Cookie', teacher.cookie).send({ integerAnswer: 7 })).status).toBe(200);
    const q3row = await prisma.testQuestion.findUniqueOrThrow({ where: { id: q3 } });
    expect(q3row.correctAnswerJson).toEqual({ type: 'integer', value: 7 });
  });
});
