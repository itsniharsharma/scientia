import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { prisma } from '../../lib/prisma';
import { cleanupTestUsers, registerTestOrganisation, registerTestTeacher, registerTestStudent } from './helpers';

const skipIfNoDb = !process.env.DATABASE_URL ? it.skip : it;

async function studentInSchool(orgId: string, teacherCookie: string, suffix: string) {
  const s = await registerTestStudent(suffix);
  const res = await request(app).post(`/organisations/${orgId}/students`).set('Cookie', teacherCookie).send({ username: s.username });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { ...s, id: res.body.studentId as string };
}

const freshPhone = () => `8${Math.floor(100000000 + Math.random() * 900000000)}`;

describe('Teacher edits a student record in School management', () => {
  afterAll(async () => {
    await cleanupTestUsers();
    await prisma.$disconnect();
  });

  skipIfNoDb('a teacher of the school can change name, phone and email; a blank email clears it', async () => {
    const org = await registerTestOrganisation();
    const teacher = await registerTestTeacher(org.id);
    const student = await studentInSchool(org.id, teacher.cookie, 'edit1');
    const phone = freshPhone();

    const res = await request(app)
      .patch(`/organisations/${org.id}/students/${student.id}`)
      .set('Cookie', teacher.cookie)
      .send({ fullName: '  Manya Bansal ', phone, email: '' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ studentId: student.id, fullName: 'Manya Bansal', phone, email: null, organisationId: org.id });
    const row = await prisma.student.findUnique({ where: { id: student.id } });
    expect(row).toMatchObject({ fullName: 'Manya Bansal', phone, email: null, username: student.username });
  });

  skipIfNoDb('a teacher of another school gets 403 and nothing changes', async () => {
    const orgA = await registerTestOrganisation();
    const orgB = await registerTestOrganisation();
    const teacherA = await registerTestTeacher(orgA.id);
    const teacherB = await registerTestTeacher(orgB.id);
    const student = await studentInSchool(orgA.id, teacherA.cookie, 'edit2');
    const before = await prisma.student.findUnique({ where: { id: student.id } });

    const res = await request(app)
      .patch(`/organisations/${orgA.id}/students/${student.id}`)
      .set('Cookie', teacherB.cookie)
      .send({ fullName: 'Hacked', phone: freshPhone(), email: null });

    expect(res.status).toBe(403);
    expect(await prisma.student.findUnique({ where: { id: student.id } })).toEqual(before);
  });

  skipIfNoDb('a student outside the school gets 404 and nothing changes', async () => {
    const org = await registerTestOrganisation();
    const teacher = await registerTestTeacher(org.id);
    const outsider = await registerTestStudent('edit3');
    const row = await prisma.student.findUniqueOrThrow({ where: { username: outsider.username } });

    const res = await request(app)
      .patch(`/organisations/${org.id}/students/${row.id}`)
      .set('Cookie', teacher.cookie)
      .send({ fullName: 'Changed', phone: freshPhone(), email: null });

    expect(res.status).toBe(404);
    expect(await prisma.student.findUnique({ where: { id: row.id } })).toEqual(row);
  });

  skipIfNoDb('a phone or email used by another account gives 409', async () => {
    const org = await registerTestOrganisation();
    const teacher = await registerTestTeacher(org.id);
    const a = await studentInSchool(org.id, teacher.cookie, 'edit4');
    const b = await studentInSchool(org.id, teacher.cookie, 'edit5');
    const bRow = await prisma.student.findUniqueOrThrow({ where: { id: b.id } });

    const phoneTaken = await request(app)
      .patch(`/organisations/${org.id}/students/${a.id}`)
      .set('Cookie', teacher.cookie)
      .send({ fullName: 'A', phone: bRow.phone, email: null });
    expect(phoneTaken.status).toBe(409);
    expect(phoneTaken.body.error).toMatch(/phone/);

    const emailTaken = await request(app)
      .patch(`/organisations/${org.id}/students/${a.id}`)
      .set('Cookie', teacher.cookie)
      .send({ fullName: 'A', phone: freshPhone(), email: bRow.email });
    expect(emailTaken.status).toBe(409);
    expect(emailTaken.body.error).toMatch(/email/);
  });

  skipIfNoDb('an invalid phone is rejected with 400', async () => {
    const org = await registerTestOrganisation();
    const teacher = await registerTestTeacher(org.id);
    const s = await studentInSchool(org.id, teacher.cookie, 'edit6');

    const res = await request(app)
      .patch(`/organisations/${org.id}/students/${s.id}`)
      .set('Cookie', teacher.cookie)
      .send({ fullName: 'S', phone: '12345', email: null });
    expect(res.status).toBe(400);
  });
});
