import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

vi.mock('../modules/papers/papers.service', () => ({
  listPapers: vi.fn(async () => []),
  createTestFromPaper: vi.fn(async () => ({ id: 'test-1' })),
}));

import app from '../app';
import { createTestFromPaper, listPapers } from '../modules/papers/papers.service';

const cookie = (role: 'STUDENT' | 'TEACHER') =>
  `auth_token=${jwt.sign({ sub: 't1', role }, process.env.JWT_SECRET!)}`;

const body = { name: 'Unit Test 1', durationMinutes: 60, scheduledAt: '2026-12-05T04:30:00.000Z' };

describe('/papers', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists only for teachers', async () => {
    expect((await request(app).get('/papers').set('Cookie', cookie('TEACHER'))).status).toBe(200);
    expect(listPapers).toHaveBeenCalledWith('t1');
    expect((await request(app).get('/papers').set('Cookie', cookie('STUDENT'))).status).toBe(403);
    expect((await request(app).get('/papers')).status).toBe(401);
  });

  it('creates a test from a paper', async () => {
    const res = await request(app).post('/papers/p1/tests').set('Cookie', cookie('TEACHER')).send(body);
    expect(res.status).toBe(201);
    expect(createTestFromPaper).toHaveBeenCalledWith('t1', 'p1', body);
  });

  it('validates the schedule before touching the paper', async () => {
    const res = await request(app)
      .post('/papers/p1/tests')
      .set('Cookie', cookie('TEACHER'))
      .send({ ...body, durationMinutes: 2 });
    expect(res.status).toBe(400);
    expect(createTestFromPaper).not.toHaveBeenCalled();
  });
});
