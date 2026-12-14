import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { prisma } from '../../lib/prisma';
import { RUN_ID, cleanupTestUsers, registerTestOrganisation, registerTestStudent, registerTestTeacher } from './helpers';

const skipIfNoDb = !process.env.DATABASE_URL ? it.skip : it;

describe('Organisation Integration', () => {
  afterAll(async () => {
    await cleanupTestUsers();
    await prisma.$disconnect();
  });

  skipIfNoDb('POST /organisations/register — creates an organisation, independent of any teacher', async () => {
    const name = `${RUN_ID}orgAlpha`;
    const res = await request(app).post('/organisations/register').send({ name });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.name).toBe(name);
  });

  skipIfNoDb('POST /organisations/register — 409 on exact duplicate name', async () => {
    const name = `${RUN_ID}orgDup`;
    await request(app).post('/organisations/register').send({ name });
    const res = await request(app).post('/organisations/register').send({ name });

    expect(res.status).toBe(409);
  });

  skipIfNoDb('POST /organisations/register — 409 on case-insensitive duplicate name', async () => {
    const name = `${RUN_ID}orgCase`;
    await request(app).post('/organisations/register').send({ name });
    const res = await request(app)
      .post('/organisations/register')
      .send({ name: name.toUpperCase() });

    expect(res.status).toBe(409);
  });

  skipIfNoDb('GET /organisations — public, lists organisations for the signup dropdown', async () => {
    const org = await registerTestOrganisation();

    const res = await request(app).get('/organisations');
    expect(res.status).toBe(200);
    const ids: string[] = res.body.map((o: { id: string }) => o.id);
    expect(ids).toContain(org.id);
  });

  skipIfNoDb('GET /organisations — requires no authentication', async () => {
    const res = await request(app).get('/organisations');
    expect(res.status).toBe(200);
  });

  skipIfNoDb('a teacher cannot join another school to see its students', async () => {
    const orgA = await registerTestOrganisation();
    const orgB = await registerTestOrganisation();
    const teacher = await registerTestTeacher(orgA.id);

    const join = await request(app).post(`/organisations/${orgB.id}/join`).set('Cookie', teacher.cookie);
    expect(join.status).toBe(404);
    const list = await request(app).get(`/organisations/${orgB.id}/students`).set('Cookie', teacher.cookie);
    expect(list.status).toBe(403);
  });

  skipIfNoDb('students list: newest first with phone and email; a teacher can remove a student from their own school only', async () => {
    const org = await registerTestOrganisation();
    const other = await registerTestOrganisation();
    const teacher = await registerTestTeacher(org.id);
    const outsider = await registerTestTeacher(other.id);
    const first = await registerTestStudent();
    const second = await registerTestStudent();

    for (const s of [first, second]) {
      const res = await request(app).post(`/organisations/${org.id}/students`).set('Cookie', teacher.cookie).send({ username: s.username });
      expect(res.status).toBe(201);
    }

    const list = await request(app).get(`/organisations/${org.id}/students`).set('Cookie', teacher.cookie);
    expect(list.status).toBe(200);
    expect(list.body.map((r: { username: string }) => r.username)).toEqual([second.username, first.username]);
    expect(list.body[0].phone).toMatch(/^9\d{9}$/);
    expect(list.body[0].email).toBe(`${second.username}@example.test`);

    const id = list.body[1].studentId;
    expect((await request(app).delete(`/organisations/${org.id}/students/${id}`).set('Cookie', outsider.cookie)).status).toBe(403);
    expect((await request(app).delete(`/organisations/${org.id}/students/${id}`).set('Cookie', teacher.cookie)).status).toBe(204);
    expect((await request(app).delete(`/organisations/${org.id}/students/${id}`).set('Cookie', teacher.cookie)).status).toBe(404);

    const after = await request(app).get(`/organisations/${org.id}/students`).set('Cookie', teacher.cookie);
    expect(after.body.map((r: { username: string }) => r.username)).toEqual([second.username]);
  });

  skipIfNoDb('batches: only school students can be added, newest first; leaving the school also leaves its batches', async () => {
    const org = await registerTestOrganisation();
    const teacher = await registerTestTeacher(org.id);
    const batch = await request(app).post('/teacher/batches').set('Cookie', teacher.cookie).send({ name: `${RUN_ID}b`, organisationId: org.id });
    expect(batch.status).toBe(201);
    const batchUrl = `/teacher/batches/${batch.body.id}`;

    const [a, b] = [await registerTestStudent(), await registerTestStudent()];

    const outsider = await request(app).post(`${batchUrl}/students`).set('Cookie', teacher.cookie).send({ username: a.username });
    expect(outsider.status).toBeGreaterThanOrEqual(400);
    expect(outsider.body.message ?? outsider.body.error).toMatch(/not in your school/i);

    for (const s of [a, b]) {
      expect((await request(app).post(`/organisations/${org.id}/students`).set('Cookie', teacher.cookie).send({ username: s.username })).status).toBe(201);
      const added = await request(app).post(`${batchUrl}/students`).set('Cookie', teacher.cookie).send({ username: s.username });
      expect(added.status).toBe(201);
      expect(added.body.phone).toBeTruthy();
      await new Promise((r) => setTimeout(r, 10));
    }

    const detail = await request(app).get(batchUrl).set('Cookie', teacher.cookie);
    expect(detail.body.students.map((s: { username: string }) => s.username)).toEqual([b.username, a.username]);
    expect(detail.body.students[0].email).toBe(`${b.username}@example.test`);

    const aId = detail.body.students[1].studentId;
    expect((await request(app).delete(`/organisations/${org.id}/students/${aId}`).set('Cookie', teacher.cookie)).status).toBe(204);
    const after = await request(app).get(batchUrl).set('Cookie', teacher.cookie);
    expect(after.body.students.map((s: { username: string }) => s.username)).toEqual([b.username]);
  });
});
