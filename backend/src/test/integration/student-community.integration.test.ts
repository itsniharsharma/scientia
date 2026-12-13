// Global student accounts + Join Community, end to end through the real API
// and a real Postgres: enrolment, multi-institute dashboards, institute
// labels, leaving/rejoining, and the authorization boundaries between
// students, institutes and teachers.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { prisma } from '../../lib/prisma';
import { RUN_ID, cleanupTestUsers, registerTestOrganisation, registerTestTeacher } from './helpers';

const skipIfNoDb = !process.env.DATABASE_URL ? it.skip : it;
const hasDb = !!process.env.DATABASE_URL;

let seq = 0;
async function newStudent(tag: string) {
  seq += 1;
  const username = `${RUN_ID}${tag}${seq}`;
  const password = 'TestPass123!';
  const res = await request(app)
    .post('/auth/student/register')
    .send({
      firstName: 'Stu',
      lastName: tag,
      phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      email: `${username}@example.test`,
      username,
      password,
    });
  if (res.status !== 201) throw new Error(`student register failed: ${JSON.stringify(res.body)}`);
  const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
  return { id: res.body.user.id as string, username, password, cookie };
}

const subjectName = `${RUN_ID}subject`;
let subjectId: string;
const createdTestIds: string[] = [];

// Option ids are UUIDs, as in real tests (the answer validator requires it).
const OPT_A = '11111111-1111-4111-8111-111111111111';
const OPT_B = '22222222-2222-4222-8222-222222222222';

/** A test that is open right now (started 1 min ago, 60 min long), with two
 * single-choice questions whose correct option is OPT_A. */
async function createOpenTest(teacherId: string, batchId: string | null, name: string) {
  const test = await prisma.test.create({
    data: {
      name: `${RUN_ID}${name}`,
      teacherId,
      subjectId,
      batchId,
      durationMinutes: 60,
      scheduledAt: new Date(Date.now() - 60_000),
      status: 'SCHEDULED',
      testQuestions: {
        create: [1, 2].map((position) => ({
          position,
          questionType: 'SINGLE_CHOICE' as const,
          questionText: `Q${position}`,
          optionsJson: [
            { id: OPT_A, position: 1, optionText: 'A', optionImageUrl: null, isCorrect: true },
            { id: OPT_B, position: 2, optionText: 'B', optionImageUrl: null, isCorrect: false },
          ],
          correctAnswerJson: { type: 'choice', optionIds: [OPT_A] },
        })),
      },
    },
    include: { testQuestions: { orderBy: { position: 'asc' } } },
  });
  createdTestIds.push(test.id);
  return test;
}

async function createBatch(teacherCookie: string, organisationId: string, name: string) {
  const res = await request(app)
    .post('/teacher/batches')
    .set('Cookie', teacherCookie)
    .send({ name: `${RUN_ID}${name}`, organisationId });
  if (res.status !== 201) throw new Error(`batch create failed: ${JSON.stringify(res.body)}`);
  return res.body.id as string;
}

async function teacherAddsToBatch(teacherCookie: string, batchId: string, username: string) {
  return request(app).post(`/teacher/batches/${batchId}/students`).set('Cookie', teacherCookie).send({ username });
}

const join = (cookie: string, orgId: string) =>
  request(app).put(`/student/institutes/${orgId}/membership`).set('Cookie', cookie);
const leave = (cookie: string, orgId: string) =>
  request(app).delete(`/student/institutes/${orgId}/membership`).set('Cookie', cookie);
const enrolmentRows = (studentId: string, organisationId: string) =>
  prisma.studentOrganisation.count({ where: { studentId, organisationId } });

describe('Global student accounts & Join Community', () => {
  // Two independent institutes, each with its own teacher, batch and test.
  let mts: { id: string; name: string; slug: string };
  let abc: { id: string; name: string; slug: string };
  let mtsTeacher: { id: string; cookie: string };
  let abcTeacher: { id: string; cookie: string };
  let mtsBatch: string;
  let abcBatch: string;
  let mtsTest: Awaited<ReturnType<typeof createOpenTest>>;
  let abcTest: Awaited<ReturnType<typeof createOpenTest>>;
  let priya: Awaited<ReturnType<typeof newStudent>>;

  beforeAll(async () => {
    if (!hasDb) return;
    subjectId = (await prisma.subject.create({ data: { name: subjectName } })).id;

    const mtsOrg = await registerTestOrganisation('mts');
    const abcOrg = await registerTestOrganisation('abc');
    const slugOf = async (id: string) => (await prisma.organisation.findUniqueOrThrow({ where: { id } })).slug;
    mts = { ...mtsOrg, slug: await slugOf(mtsOrg.id) };
    abc = { ...abcOrg, slug: await slugOf(abcOrg.id) };

    mtsTeacher = await registerTestTeacher(mts.id);
    abcTeacher = await registerTestTeacher(abc.id);
    mtsBatch = await createBatch(mtsTeacher.cookie, mts.id, 'mtsBatch');
    abcBatch = await createBatch(abcTeacher.cookie, abc.id, 'abcBatch');
    mtsTest = await createOpenTest(mtsTeacher.id, mtsBatch, 'mtsPhysics');
    abcTest = await createOpenTest(abcTeacher.id, abcBatch, 'abcChem');

    priya = await newStudent('priya');
  });

  afterAll(async () => {
    if (!hasDb) return;
    await prisma.attempt.deleteMany({ where: { testId: { in: createdTestIds } } });
    await prisma.test.deleteMany({ where: { id: { in: createdTestIds } } });
    await cleanupTestUsers();
    await prisma.subject.deleteMany({ where: { name: subjectName } });
    await prisma.$disconnect();
  });

  // ── Accounts ────────────────────────────────────────────────────────────────

  skipIfNoDb('a new student exists with zero institutes and an empty dashboard', async () => {
    const s = await newStudent('fresh');
    const inst = await request(app).get('/student/institutes').set('Cookie', s.cookie);
    expect(inst.status).toBe(200);
    const mine = inst.body.filter((i: { id: string }) => i.id === mts.id || i.id === abc.id);
    expect(mine).toHaveLength(2);
    expect(mine.every((i: { joined: boolean }) => i.joined === false)).toBe(true);

    for (const path of ['/student/batches', '/student/tests', '/student/attempts']) {
      const r = await request(app).get(path).set('Cookie', s.cookie);
      expect(r.status).toBe(200);
      expect(r.body).toEqual([]);
    }
    const dash = await request(app).get('/student/dashboard').set('Cookie', s.cookie);
    expect(dash.body.upcomingTests).toEqual([]);
    expect(dash.body.recentAttempts).toEqual([]);
    expect(await prisma.studentOrganisation.count({ where: { studentId: s.id } })).toBe(0);
  });

  skipIfNoDb('the same credentials log in, and usernames are globally unique', async () => {
    const s = await newStudent('login');
    const ok = await request(app).post('/auth/student/login').send({ username: s.username, password: s.password });
    expect(ok.status).toBe(200);

    const dup = await request(app)
      .post('/auth/student/register')
      .send({
        firstName: 'Dup', lastName: 'User', phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        email: `${s.username}-dup@example.test`, username: s.username.toUpperCase(), password: 'TestPass123!',
      });
    expect(dup.status).toBe(409);
  });

  // ── Directory ───────────────────────────────────────────────────────────────

  skipIfNoDb('the public directory lists institutes without logging in', async () => {
    const res = await request(app).get('/organisations/directory');
    expect(res.status).toBe(200);
    const entry = res.body.find((i: { id: string }) => i.id === mts.id);
    expect(entry).toMatchObject({ id: mts.id, name: mts.name, slug: mts.slug, teacherCount: 1 });
    expect(typeof entry.studentCount).toBe('number');
  });

  // ── Join / leave ────────────────────────────────────────────────────────────

  skipIfNoDb('join, join again (idempotent), join a second institute', async () => {
    const s = await newStudent('joiner');
    const first = await join(s.cookie, mts.id);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ id: mts.id, joined: true });
    expect(first.body.joinedAt).toBeTruthy();

    const again = await join(s.cookie, mts.id);
    expect(again.status).toBe(200);
    expect(again.body.joined).toBe(true);
    expect(await enrolmentRows(s.id, mts.id)).toBe(1);

    expect((await join(s.cookie, abc.id)).status).toBe(200);
    const list = await request(app).get('/student/institutes').set('Cookie', s.cookie);
    const joined = list.body.filter((i: { joined: boolean }) => i.joined).map((i: { id: string }) => i.id).sort();
    expect(joined).toEqual([mts.id, abc.id].sort());
    // Self-joined: no assigning teacher.
    const row = await prisma.studentOrganisation.findUniqueOrThrow({
      where: { studentId_organisationId: { studentId: s.id, organisationId: mts.id } },
    });
    expect(row.assignedByTeacherId).toBeNull();
  });

  skipIfNoDb('concurrent join requests create exactly one enrolment', async () => {
    const s = await newStudent('race');
    const results = await Promise.all(Array.from({ length: 6 }, () => join(s.cookie, abc.id)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await enrolmentRows(s.id, abc.id)).toBe(1);
  });

  skipIfNoDb('leave, leave again (idempotent), rejoin; leaving one keeps the other', async () => {
    const s = await newStudent('leaver');
    await join(s.cookie, mts.id);
    await join(s.cookie, abc.id);

    expect((await leave(s.cookie, mts.id)).status).toBe(204);
    expect((await leave(s.cookie, mts.id)).status).toBe(204);
    expect(await enrolmentRows(s.id, mts.id)).toBe(0);
    expect(await enrolmentRows(s.id, abc.id)).toBe(1);

    const rejoin = await join(s.cookie, mts.id);
    expect(rejoin.body.joined).toBe(true);
    expect(await enrolmentRows(s.id, mts.id)).toBe(1);
  });

  skipIfNoDb('two students join the same institute independently', async () => {
    const a = await newStudent('twinA');
    const b = await newStudent('twinB');
    await join(a.cookie, mts.id);
    await join(b.cookie, mts.id);
    await leave(a.cookie, mts.id);
    expect(await enrolmentRows(a.id, mts.id)).toBe(0);
    expect(await enrolmentRows(b.id, mts.id)).toBe(1);
  });

  skipIfNoDb('unknown institute ids are rejected, and only students can use these routes', async () => {
    const s = await newStudent('bad');
    const fake = '00000000-0000-0000-0000-000000000000';
    expect((await join(s.cookie, fake)).status).toBe(404);
    expect((await leave(s.cookie, fake)).status).toBe(404);
    expect((await join(s.cookie, 'not-a-uuid')).status).toBe(404);
    expect(await prisma.studentOrganisation.count({ where: { studentId: s.id } })).toBe(0);

    expect((await request(app).get('/student/institutes')).status).toBe(401);
    expect((await join(mtsTeacher.cookie, mts.id)).status).toBe(403);
  });

  // ── Multi-institute dashboard ───────────────────────────────────────────────

  skipIfNoDb('teachers add Priya to their batches once she has joined their institutes', async () => {
    // Not enrolled yet: a teacher cannot put her in a batch.
    expect((await teacherAddsToBatch(mtsTeacher.cookie, mtsBatch, priya.username)).status).not.toBe(201);

    await join(priya.cookie, mts.id);
    await join(priya.cookie, abc.id);
    expect((await teacherAddsToBatch(mtsTeacher.cookie, mtsBatch, priya.username)).status).toBe(201);
    expect((await teacherAddsToBatch(abcTeacher.cookie, abcBatch, priya.username)).status).toBe(201);
    // A teacher cannot add her to ANOTHER institute's batch.
    expect((await teacherAddsToBatch(mtsTeacher.cookie, abcBatch, priya.username)).status).toBe(403);
  });

  skipIfNoDb('batches and upcoming tests from both institutes appear, each with its own institute', async () => {
    const batches = await request(app).get('/student/batches').set('Cookie', priya.cookie);
    expect(batches.status).toBe(200);
    const byId = Object.fromEntries(batches.body.map((b: { id: string }) => [b.id, b]));
    expect(byId[mtsBatch].institute).toEqual({ id: mts.id, name: mts.name, slug: mts.slug });
    expect(byId[abcBatch].institute).toEqual({ id: abc.id, name: abc.name, slug: abc.slug });

    const detail = await request(app).get(`/student/batches/${abcBatch}`).set('Cookie', priya.cookie);
    expect(detail.status).toBe(200);
    expect(detail.body.institute.slug).toBe(abc.slug);

    const tests = await request(app).get('/student/tests').set('Cookie', priya.cookie);
    const t = Object.fromEntries(tests.body.map((x: { id: string }) => [x.id, x]));
    expect(t[mtsTest.id].institute.slug).toBe(mts.slug);
    expect(t[abcTest.id].institute.slug).toBe(abc.slug);

    const dash = await request(app).get('/student/dashboard').set('Cookie', priya.cookie);
    const upcoming = Object.fromEntries(dash.body.upcomingTests.map((x: { id: string }) => [x.id, x]));
    expect(upcoming[mtsTest.id].institute.slug).toBe(mts.slug);
    expect(upcoming[abcTest.id].institute.slug).toBe(abc.slug);
  });

  skipIfNoDb('Priya takes both tests: start, answer, submit, scored, in Recent Tests with the right institute', async () => {
    for (const [test, correct] of [[mtsTest, 2], [abcTest, 1]] as const) {
      const start = await request(app).post('/attempts').set('Cookie', priya.cookie).send({ testId: test.id });
      expect(start.status).toBe(201);
      const attemptId = start.body.id;
      const answers = test.testQuestions.map((q, i) => ({
        testQuestionId: q.id,
        selectedAnswerJson: { type: 'choice', optionIds: [i < correct ? OPT_A : OPT_B] },
      }));
      expect((await request(app).put(`/attempts/${attemptId}/responses`).set('Cookie', priya.cookie).send({ responses: answers })).status).toBe(200);
      const submit = await request(app).post(`/attempts/${attemptId}/submit`).set('Cookie', priya.cookie);
      expect(submit.status).toBe(200);
      expect(submit.body.status).toBe('SUBMITTED');
      expect(submit.body.score).toBe(correct * 4 - (2 - correct));
    }

    const recent = await request(app).get('/student/attempts').set('Cookie', priya.cookie);
    const byTest = Object.fromEntries(recent.body.map((a: { testId: string }) => [a.testId, a]));
    expect(byTest[mtsTest.id].institute.slug).toBe(mts.slug);
    expect(byTest[abcTest.id].institute.slug).toBe(abc.slug);
    expect(byTest[mtsTest.id].score).toBe(8);
    expect(byTest[abcTest.id].score).toBe(3);

    // Each teacher sees only their own test's result.
    const mtsAnalytics = await request(app).get(`/tests/${mtsTest.id}/analytics`).set('Cookie', mtsTeacher.cookie);
    expect(mtsAnalytics.status).toBe(200);
    expect(mtsAnalytics.body.students.map((s: { username: string }) => s.username)).toEqual([priya.username]);
    expect((await request(app).get(`/tests/${abcTest.id}/analytics`).set('Cookie', mtsTeacher.cookie)).status).toBe(403);
  });

  skipIfNoDb('leaving ABC hides only ABC, deletes nothing, and rejoining brings it all back', async () => {
    const attemptsBefore = await prisma.attempt.count({ where: { studentId: priya.id } });
    expect((await leave(priya.cookie, abc.id)).status).toBe(204);

    const batches = await request(app).get('/student/batches').set('Cookie', priya.cookie);
    expect(batches.body.map((b: { id: string }) => b.id)).toEqual([mtsBatch]);
    const tests = await request(app).get('/student/tests').set('Cookie', priya.cookie);
    expect(tests.body.map((t: { id: string }) => t.id)).not.toContain(abcTest.id);
    expect(tests.body.map((t: { id: string }) => t.id)).toContain(mtsTest.id);
    const recent = await request(app).get('/student/attempts').set('Cookie', priya.cookie);
    expect(recent.body.map((a: { testId: string }) => a.testId)).toEqual([mtsTest.id]);
    const dash = await request(app).get('/student/dashboard').set('Cookie', priya.cookie);
    expect(dash.body.recentAttempts.map((a: { testId: string }) => a.testId)).toEqual([mtsTest.id]);
    expect(dash.body.stats.totalAttempts).toBe(1);
    expect((await request(app).get(`/student/batches/${abcBatch}`).set('Cookie', priya.cookie)).status).toBe(403);

    // Nothing was deleted: attempt rows, batch membership, and the ABC
    // teacher's results are all still there.
    expect(await prisma.attempt.count({ where: { studentId: priya.id } })).toBe(attemptsBefore);
    expect(await prisma.batchStudent.count({ where: { batchId: abcBatch, studentId: priya.id } })).toBe(1);
    const abcAnalytics = await request(app).get(`/tests/${abcTest.id}/analytics`).set('Cookie', abcTeacher.cookie);
    expect(abcAnalytics.body.students.map((s: { username: string }) => s.username)).toEqual([priya.username]);

    await join(priya.cookie, abc.id);
    const back = await request(app).get('/student/batches').set('Cookie', priya.cookie);
    expect(back.body.map((b: { id: string }) => b.id).sort()).toEqual([mtsBatch, abcBatch].sort());
    const recentBack = await request(app).get('/student/attempts').set('Cookie', priya.cookie);
    expect(recentBack.body).toHaveLength(2);
  });

  // ── Authorization ───────────────────────────────────────────────────────────

  skipIfNoDb('a student cannot start a test of an institute they have not joined, even if in its batch', async () => {
    const s = await newStudent('gate');
    await join(s.cookie, abc.id);
    await teacherAddsToBatch(abcTeacher.cookie, abcBatch, s.username);
    const extra = await createOpenTest(abcTeacher.id, abcBatch, 'abcGate');
    await leave(s.cookie, abc.id);

    const start = await request(app).post('/attempts').set('Cookie', s.cookie).send({ testId: extra.id });
    expect(start.status).toBe(403);
    expect(await prisma.attempt.count({ where: { studentId: s.id } })).toBe(0);
  });

  skipIfNoDb('a student cannot start a test of a batch they are not in, or a test with no batch', async () => {
    const s = await newStudent('outsider');
    await join(s.cookie, mts.id); // enrolled in the institute, but not in its batch
    expect((await request(app).post('/attempts').set('Cookie', s.cookie).send({ testId: mtsTest.id })).status).toBe(403);

    const orphan = await createOpenTest(mtsTeacher.id, null, 'noBatch');
    expect((await request(app).post('/attempts').set('Cookie', s.cookie).send({ testId: orphan.id })).status).toBe(403);
    // ...and a batchless test is no longer shown to every student on the platform.
    const tests = await request(app).get('/student/tests').set('Cookie', s.cookie);
    expect(tests.body.map((t: { id: string }) => t.id)).not.toContain(orphan.id);

    expect(
      (await request(app).post('/attempts').set('Cookie', s.cookie).send({ testId: '00000000-0000-0000-0000-000000000000' })).status,
    ).toBe(404);
  });

  skipIfNoDb("a student cannot read another student's attempt or someone else's batch", async () => {
    const intruder = await newStudent('intruder');
    await join(intruder.cookie, mts.id);
    const priyaAttempt = await prisma.attempt.findFirstOrThrow({ where: { studentId: priya.id, testId: mtsTest.id } });

    expect((await request(app).get(`/attempts/${priyaAttempt.id}`).set('Cookie', intruder.cookie)).status).toBe(403);
    expect((await request(app).get(`/attempts/${priyaAttempt.id}/review`).set('Cookie', intruder.cookie)).status).toBe(403);
    expect((await request(app).post(`/attempts/${priyaAttempt.id}/submit`).set('Cookie', intruder.cookie)).status).toBe(403);
    expect((await request(app).get(`/student/batches/${mtsBatch}`).set('Cookie', intruder.cookie)).status).toBe(403);
  });

  skipIfNoDb("a student cannot reach any teacher or institute-management function", async () => {
    const s = await newStudent('notTeacher');
    await join(s.cookie, mts.id);
    const attempts: Array<[string, request.Test]> = [
      ['list batches', request(app).get('/teacher/batches').set('Cookie', s.cookie)],
      ['batch detail', request(app).get(`/teacher/batches/${mtsBatch}`).set('Cookie', s.cookie)],
      ['institute students', request(app).get(`/organisations/${mts.id}/students`).set('Cookie', s.cookie)],
      ['assign student', request(app).post(`/organisations/${mts.id}/students`).set('Cookie', s.cookie).send({ username: s.username })],
      ['test analytics', request(app).get(`/tests/${mtsTest.id}/analytics`).set('Cookie', s.cookie)],
      ['create batch', request(app).post('/teacher/batches').set('Cookie', s.cookie).send({ name: 'x', organisationId: mts.id })],
    ];
    for (const [label, req] of attempts) {
      const res = await req;
      expect([label, res.status]).toEqual([label, 403]);
    }
  });

  skipIfNoDb("a teacher cannot generate a test into another teacher's batch", async () => {
    const res = await request(app)
      .post('/tests/generate')
      .set('Cookie', mtsTeacher.cookie)
      .send({
        name: 'sneaky',
        subjectId,
        topicIds: ['00000000-0000-0000-0000-000000000001'],
        questionCount: 1,
        durationMinutes: 30,
        scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
        batchId: abcBatch,
      });
    expect(res.status).toBe(403);
    expect(await prisma.test.count({ where: { batchId: abcBatch, name: 'sneaky' } })).toBe(0);
  });

  skipIfNoDb("a teacher's existing Student Management view sees self-joined students", async () => {
    const s = await newStudent('selfjoin');
    await join(s.cookie, mts.id);
    const res = await request(app).get(`/organisations/${mts.id}/students`).set('Cookie', mtsTeacher.cookie);
    expect(res.status).toBe(200);
    const row = res.body.find((r: { username: string }) => r.username === s.username);
    expect(row).toMatchObject({ studentId: s.id, assignedByTeacherId: null });
    // ...but not another institute's.
    expect((await request(app).get(`/organisations/${abc.id}/students`).set('Cookie', mtsTeacher.cookie)).status).toBe(403);
  });
});
