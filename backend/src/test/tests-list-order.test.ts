import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/prisma', () => ({ prisma: {} }));
vi.mock('../modules/tests/generation/generation.service', () => ({ generateAndPersistTest: vi.fn() }));
vi.mock('../modules/attempts/attempts.service', () => ({ expireOpenAttempts: vi.fn(), rescoreTest: vi.fn() }));
// The cached copy comes back in creation order, as an older server version
// (or the DB's natural order) would have stored it.
vi.mock('../shared/cache', () => ({
  getCached: vi.fn(async () => [
    test('pt9', '2026-12-29T05:30:00.000Z', '2026-12-17T14:00:00.000Z'),
    test('neet-pt8', '2026-12-30T05:30:00.000Z', '2026-12-15T09:00:00.000Z'),
    test('pt10-late', '2026-12-31T05:30:00.000Z', '2026-12-17T15:00:00.000Z'),
    test('pt10-early', '2026-12-31T05:30:00.000Z', '2026-12-17T10:00:00.000Z'),
    test('flt1', '2026-12-13T03:30:00.000Z', '2026-12-06T11:00:00.000Z'),
  ]),
  invalidate: vi.fn(),
  CACHE_KEYS: { teacherTests: (id: string) => `teacher:${id}:tests` },
  TTL: { TEACHER_TESTS: 900 },
}));

function test(id: string, scheduledAt: string, createdAt: string) {
  return { id, scheduledAt, createdAt };
}

import { listTests } from '../modules/tests/tests.service';

describe('listTests order', () => {
  it('puts the latest test date first, whatever order the cache holds', async () => {
    const tests = await listTests('teacher-1');
    expect(tests.map((t) => t.id)).toEqual(['pt10-late', 'pt10-early', 'neet-pt8', 'pt9', 'flt1']);
  });
});
