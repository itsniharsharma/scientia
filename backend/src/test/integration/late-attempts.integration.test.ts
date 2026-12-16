// A student who missed a test can still write it after it ends: the
// attempt gets the full duration from its own start, the result and
// solutions open on submit, and it stays out of the class results.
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

let seq = 0;
const subjectName = `${RUN_ID}latesubject`;
let subjectId: string;
const createdTestIds: string[] = [];
let teacher: { id: string; cookie: string };
let batchId: string;
let orgId: string;

async function newStudent() {
  seq += 1;
  const username = `${RUN_ID}late${seq}`;
  const res = await request(app).post('/auth/student/register').send({
    firstName: 'Stu',
    lastName: 'Late',
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `${username}@example.test`,
    username,
    password: 'TestPass123!',
  });
  if (res.status !== 201) throw new Error(`student register failed: ${JSON.stringify(res.body)}`);
  const s = { id: res.body.user.id as string, username, cookie: (res.headers['set-cookie'] as unknown as string[])[0] };
  await request(app).put(`/student/institutes/${orgId}/membership`).set('Cookie', s.cookie);
  const add = await request(app).post(`/teacher/batches/${batchId}/students`).set('Cookie', teacher.cookie).send({ username });
  if (add.status !== 201) throw new Error(`add to batch failed: ${JSON.stringify(add.body)}`);
  return s;
}

/** One single-choice question, A correct (+4 / −1). */
async function createTest(startedMinutesAgo: number, durationMinutes: number) {
  const test = await prisma.test.create({
    data: {
      name: `${RUN_ID}latetest${createdTestIds.length}`,
      teacherId: teacher.id,
      subjectId,
      batchId,
      durationMinutes,
      scheduledAt: new Date(Date.now() - startedMinutesAgo * 60_000),
      status: 'SCHEDULED',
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
        ],
      },
    },
    include: { testQuestions: true },
  });
  createdTestIds.push(test.id);
  return test;
}

const start = (cookie: string, testId: string) => request(app).post('/attempts').set('Cookie', cookie).send({ testId });
const answer = (cookie: string, attemptId: string, testQuestionId: string, optionId: string) =>
  request(app)
    .put(`/attempts/${attemptId}/responses`)
    .set('Cookie', cookie)
    .send({ responses: [{ testQuestionId, selectedAnswerJson: { type: 'choice', optionIds: [optionId] } }] });
const submit = (cookie: string, attemptId: string) => request(app).post(`/attempts/${attemptId}/submit`).set('Cookie', cookie);

describe('Late attempts (missed tests)', () => {
  beforeAll(async () => {
    if (!hasDb) return;
    subjectId = (await prisma.subject.create({ data: { name: subjectName } })).id;
    const org = await registerTestOrganisation('late');
    orgId = org.id;
    teacher = await registerTestTeacher(org.id);
    const b = await request(app)
      .post('/teacher/batches')
      .set('Cookie', teacher.cookie)
      .send({ name: `${RUN_ID}lateBatch`, organisationId: org.id });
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

  skipIfNoDb('lists a missed test, on the Tests page and the dashboard', async () => {
    const test = await createTest(120, 60); // ended an hour ago
    const s = await newStudent();

    const list = await request(app).get('/student/tests').set('Cookie', s.cookie);
    const row = list.body.find((t: { id: string }) => t.id === test.id);
    expect(row).toMatchObject({ missed: true, attemptStatus: null });

    const dash = await request(app).get('/student/dashboard').set('Cookie', s.cookie);
    expect(dash.body.missedTests.map((t: { id: string }) => t.id)).toContain(test.id);
    expect(dash.body.missedCount).toBeGreaterThanOrEqual(1);
    expect(dash.body.upcomingTests.map((t: { id: string }) => t.id)).not.toContain(test.id);
  });

  skipIfNoDb('a missed test can be written late, with the full duration from the start', async () => {
    const test = await createTest(120, 60);
    const s = await newStudent();
    const res = await start(s.cookie, test.id);
    expect(res.status).toBe(201);
    expect(res.body.isLate).toBe(true);
    const left = Date.parse(res.body.deadline) - Date.now();
    expect(left).toBeGreaterThan(59 * 60_000);
    expect(left).toBeLessThanOrEqual(60 * 60_000);

    // Shown as in progress (the dashboard's "Continue"), no longer as missed.
    const dash = await request(app).get('/student/dashboard').set('Cookie', s.cookie);
    expect(dash.body.missedTests.map((t: { id: string }) => t.id)).not.toContain(test.id);
    const live = dash.body.upcomingTests.find((t: { id: string }) => t.id === test.id);
    expect(live).toMatchObject({ attemptStatus: 'IN_PROGRESS', missed: true });
    expect(live.endsAt).toBe(res.body.deadline);

    // Answers save, and the sweeper leaves it alone: the class deadline has passed, not this one.
    expect((await answer(s.cookie, res.body.id, test.testQuestions[0].id, OPT_A)).status).toBe(200);
    await sweepOverdueAttempts();
    expect((await prisma.attempt.findUniqueOrThrow({ where: { id: res.body.id } })).status).toBe('IN_PROGRESS');

    const done = await submit(s.cookie, res.body.id);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: 'SUBMITTED', score: 4, isLate: true });

    // Result and solutions are there straight away (the test is over for everyone).
    const review = await request(app).get(`/attempts/${res.body.id}/review`).set('Cookie', s.cookie);
    expect(review.status).toBe(200);
    const results = await request(app).get('/student/attempts').set('Cookie', s.cookie);
    expect(results.body.find((a: { id: string }) => a.id === res.body.id)?.isLate).toBe(true);
  });

  skipIfNoDb('a late attempt runs out after its own duration', async () => {
    const test = await createTest(120, 60);
    const s = await newStudent();
    const attemptId = (await start(s.cookie, test.id)).body.id;
    // Started 61 minutes ago: its own hour (and the grace) is over.
    await prisma.attempt.update({ where: { id: attemptId }, data: { startedAt: new Date(Date.now() - 61 * 60_000) } });
    const res = await answer(s.cookie, attemptId, test.testQuestions[0].id, OPT_A);
    expect(res.status).toBe(422);
    await sweepOverdueAttempts();
    expect((await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } })).status).toBe('EXPIRED');
  });

  skipIfNoDb('the class results leave late attempts out, and list them separately', async () => {
    const test = await createTest(30, 60); // live now
    const onTime = await newStudent();
    const missed = await newStudent();

    const a = (await start(onTime.cookie, test.id)).body;
    expect(a.isLate).toBe(false);
    await answer(onTime.cookie, a.id, test.testQuestions[0].id, OPT_B); // wrong: −1
    expect((await submit(onTime.cookie, a.id)).status).toBe(200);

    // The test ends; the student who missed it writes it afterwards.
    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: new Date(Date.now() - 120 * 60_000) } });
    const b = (await start(missed.cookie, test.id)).body;
    expect(b.isLate).toBe(true);
    await answer(missed.cookie, b.id, test.testQuestions[0].id, OPT_A); // right: +4
    expect((await submit(missed.cookie, b.id)).status).toBe(200);

    const res = await request(app).get(`/tests/${test.id}/analytics`).set('Cookie', teacher.cookie);
    expect(res.status).toBe(200);
    expect(res.body.students.map((x: { username: string }) => x.username)).toEqual([onTime.username]);
    expect(res.body.summary).toMatchObject({ highestScore: -1, lowestScore: -1, averageScore: -1 });
    expect(res.body.lateAttempts).toEqual([
      expect.objectContaining({ attemptId: b.id, username: missed.username, score: 4 }),
    ]);

    // The student's own average counts only on-time tests.
    const dash = await request(app).get('/student/dashboard').set('Cookie', missed.cookie);
    expect(dash.body.stats).toEqual({ totalAttempts: 1, averageScore: null });
  });

  skipIfNoDb('a test the teacher closed by hand cannot be started, late or early', async () => {
    const s = await newStudent();
    for (const startedMinutesAgo of [120, -60]) {
      const test = await createTest(startedMinutesAgo, 60);
      await prisma.test.update({ where: { id: test.id }, data: { status: 'COMPLETED' } });
      const res = await start(s.cookie, test.id);
      expect(res.status).toBe(422);
      expect(await prisma.attempt.count({ where: { testId: test.id } })).toBe(0);
    }
  });

  skipIfNoDb('tests from days ago: missed and still-writing are listed, finished ones are not', async () => {
    const s = await newStudent();
    const daysAgo = 3 * 24 * 60;
    const [finished, missed, writing] = await Promise.all([
      createTest(daysAgo, 60),
      createTest(daysAgo, 60),
      createTest(daysAgo, 60),
    ]);
    const f = (await start(s.cookie, finished.id)).body;
    expect((await submit(s.cookie, f.id)).status).toBe(200);
    expect((await start(s.cookie, writing.id)).status).toBe(201);

    const ids = (await request(app).get('/student/tests').set('Cookie', s.cookie)).body.map((t: { id: string }) => t.id);
    expect(ids).toContain(missed.id);
    expect(ids).toContain(writing.id);
    expect(ids).not.toContain(finished.id);
  });

  skipIfNoDb('a test written on time is not offered again once it ends', async () => {
    const test = await createTest(30, 60);
    const s = await newStudent();
    const a = (await start(s.cookie, test.id)).body;
    expect((await submit(s.cookie, a.id)).status).toBe(200);
    await prisma.test.update({ where: { id: test.id }, data: { scheduledAt: new Date(Date.now() - 120 * 60_000) } });

    const list = await request(app).get('/student/tests').set('Cookie', s.cookie);
    expect(list.body.map((t: { id: string }) => t.id)).not.toContain(test.id);
    const again = await start(s.cookie, test.id);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ATTEMPT_CLOSED');
  });
});
