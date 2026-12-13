import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { prisma } from '../../lib/prisma';
import { RUN_ID, cleanupTestUsers, registerTestOrganisation } from './helpers';

const skipIfNoDb = !process.env.DATABASE_URL ? it.skip : it;

// Proves the global username registry actually gates BOTH tables — the
// core requirement that a username can never be claimed by both a student
// and a teacher.
describe('Global Username Uniqueness', () => {
  afterAll(async () => {
    await cleanupTestUsers();
    await prisma.$disconnect();
  });

  const student = (username: string, tag: string) => ({
    firstName: 'Student',
    lastName: tag,
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `${username.replace('@', '_')}${tag}s@example.test`,
    username,
    password: 'pass1234',
  });
  const teacher = (handle: string, tag: string, organisationId: string) => ({
    firstName: 'Teacher',
    lastName: tag,
    phone: `8${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `${handle}${tag}t@example.test`,
    username: handle,
    password: 'pass1234',
    organisationId,
  });

  // Teacher login IDs are "<handle>@<school slug>", so a teacher handle can
  // match a student username without the two login IDs ever colliding. Both
  // still go through the one registry, each under its full login ID.
  skipIfNoDb("a teacher's login ID is namespaced by school, so it cannot collide with a student's", async () => {
    const username = `${RUN_ID}shared1`;
    const studentRes = await request(app).post('/auth/student/register').send(student(username, 'One'));
    expect(studentRes.status).toBe(201);

    const org = await registerTestOrganisation();
    const teacherRes = await request(app).post('/auth/teacher/register').send(teacher(username, 'One', org.id));
    expect(teacherRes.status).toBe(201);
    expect(teacherRes.body.user.username).toBe(`${username}@${org.slug}`);

    const rows = await prisma.username.findMany({
      where: { username: { in: [username, `${username}@${org.slug}`] } },
      orderBy: { username: 'asc' },
    });
    expect(rows.map((r) => [r.username, r.ownerType])).toEqual([
      [username, 'STUDENT'],
      [`${username}@${org.slug}`, 'TEACHER'],
    ]);
  });

  skipIfNoDb('the registry still gates teachers: the same handle twice in one school is 409', async () => {
    const handle = `${RUN_ID}shared2`;
    const org = await registerTestOrganisation();
    const first = await request(app).post('/auth/teacher/register').send(teacher(handle, 'Two', org.id));
    expect(first.status).toBe(201);

    const again = await request(app).post('/auth/teacher/register').send(teacher(handle, 'Three', org.id));
    expect(again.status).toBe(409);

    // The same handle at a different school is a different login ID.
    const other = await registerTestOrganisation();
    const elsewhere = await request(app).post('/auth/teacher/register').send(teacher(handle, 'Four', other.id));
    expect(elsewhere.status).toBe(201);
    expect(elsewhere.body.user.username).toBe(`${handle}@${other.slug}`);
  });

  skipIfNoDb("a student cannot claim a teacher's full login ID", async () => {
    const handle = `${RUN_ID}shared3`;
    const org = await registerTestOrganisation();
    const teacherRes = await request(app).post('/auth/teacher/register').send(teacher(handle, 'Five', org.id));
    expect(teacherRes.status).toBe(201);

    const studentRes = await request(app)
      .post('/auth/student/register')
      .send(student(teacherRes.body.user.username, 'Five'));
    expect(studentRes.status).toBe(400); // '@' is not allowed in a student username
    expect(await prisma.student.count({ where: { username: teacherRes.body.user.username } })).toBe(0);
  });

  skipIfNoDb('registration creates exactly one usernames registry row for that username, owned by the new student', async () => {
    const suffix = `${RUN_ID}count`;
    const username = `${suffix}s`;
    const res = await request(app)
      .post('/auth/student/register')
      .send({
        firstName: 'Count',
        lastName: 'Student',
        phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        email: `${username}@example.test`,
        username,
        password: 'pass1234',
      });
    expect(res.status).toBe(201);

    // Query the specific row rather than a global count — other integration
    // test files register users concurrently against the same database, so
    // a before/after total count is inherently flaky here.
    const usernameRow = await prisma.username.findUnique({ where: { username } });
    expect(usernameRow).not.toBeNull();
    expect(usernameRow?.ownerType).toBe('STUDENT');
    expect(usernameRow?.ownerId).toBe(res.body.user.id);
  });
});
