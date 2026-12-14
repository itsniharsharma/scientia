import { Prisma } from '@prisma/client';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../lib/prisma', () => ({
  prisma: {
    organisation: { count: vi.fn(), findMany: vi.fn() },
    studentOrganisation: { createMany: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() },
  },
}));
vi.mock('../shared/cache', () => ({
  invalidate: vi.fn(),
  CACHE_KEYS: { studentDashboard: (id: string) => `student:${id}:dashboard` },
}));

import { prisma } from '../lib/prisma';
import { invalidate } from '../shared/cache';
import { joinInstitute, leaveInstitute, listCommunityInstitutes } from '../modules/student/community.service';
import {
  visibleBatchWhere,
  visibleTestWhere,
  visibleAttemptWhere,
  toInstituteRef,
} from '../modules/student/institute-access';
import { NotFoundError } from '../shared/errors';

const mock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const MTS = { id: 'org-mts', name: 'MTS', slug: 'mts', createdAt: new Date('2026-01-01'), _count: { teacherOrganisations: 2, studentOrganisations: 9 } };
const ABC = { id: 'org-abc', name: 'ABC Academy', slug: 'abc-academy', createdAt: new Date('2026-02-01'), _count: { teacherOrganisations: 1, studentOrganisations: 4 } };

beforeEach(() => vi.clearAllMocks());

describe('listCommunityInstitutes', () => {
  it('marks exactly the institutes this student is enrolled in', async () => {
    mock(prisma.organisation.findMany).mockResolvedValue([ABC, MTS]);
    mock(prisma.studentOrganisation.findMany).mockResolvedValue([
      { organisationId: 'org-mts', createdAt: new Date('2026-12-01T00:00:00Z') },
    ]);

    const list = await listCommunityInstitutes('stu-1');

    expect(mock(prisma.studentOrganisation.findMany).mock.calls[0][0].where).toEqual({ studentId: 'stu-1' });
    expect(list).toEqual([
      { id: 'org-abc', name: 'ABC Academy', slug: 'abc-academy', createdAt: '2026-02-01T00:00:00.000Z', teacherCount: 1, studentCount: 4, joined: false, joinedAt: null },
      { id: 'org-mts', name: 'MTS', slug: 'mts', createdAt: '2026-01-01T00:00:00.000Z', teacherCount: 2, studentCount: 9, joined: true, joinedAt: '2026-12-01T00:00:00.000Z' },
    ]);
  });
});

describe('joinInstitute', () => {
  it('404s for an institute that does not exist, writing nothing', async () => {
    // The insert itself fails the foreign key: no row is written.
    mock(prisma.studentOrganisation.createMany).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', { code: 'P2003', clientVersion: 'test' }),
    );
    await expect(joinInstitute('stu-1', 'nope')).rejects.toThrow(NotFoundError);
    expect(prisma.organisation.count).not.toHaveBeenCalled();
  });

  it('enrols the session student as self-joined, skipping a duplicate instead of failing', async () => {
    mock(prisma.organisation.count).mockResolvedValue(1);
    mock(prisma.studentOrganisation.createMany).mockResolvedValue({ count: 0 }); // already enrolled
    mock(prisma.organisation.findMany).mockResolvedValue([MTS]);
    mock(prisma.studentOrganisation.findMany).mockResolvedValue([{ organisationId: 'org-mts', createdAt: new Date() }]);

    const result = await joinInstitute('stu-1', 'org-mts');

    expect(prisma.studentOrganisation.createMany).toHaveBeenCalledWith({
      data: [{ studentId: 'stu-1', organisationId: 'org-mts', assignedByTeacherId: null }],
      skipDuplicates: true,
    });
    expect(result).toMatchObject({ id: 'org-mts', joined: true });
    expect(invalidate).toHaveBeenCalledWith('student:stu-1:dashboard');
  });
});

describe('leaveInstitute', () => {
  it('404s for an institute that does not exist', async () => {
    mock(prisma.studentOrganisation.deleteMany).mockResolvedValue({ count: 0 });
    mock(prisma.organisation.count).mockResolvedValue(0);
    await expect(leaveInstitute('stu-1', 'nope')).rejects.toThrow(NotFoundError);
  });

  it('leaving an institute the student is not in is fine (already the asked-for state)', async () => {
    mock(prisma.studentOrganisation.deleteMany).mockResolvedValue({ count: 0 });
    mock(prisma.organisation.count).mockResolvedValue(1);
    await expect(leaveInstitute('stu-1', 'org-mts')).resolves.toBeUndefined();
  });

  it("deletes only this student's enrolment in this institute — nothing else", async () => {
    mock(prisma.studentOrganisation.deleteMany).mockResolvedValue({ count: 1 });
    await leaveInstitute('stu-1', 'org-mts');
    // Removed something, so the institute exists: no extra lookup.
    expect(prisma.organisation.count).not.toHaveBeenCalled();
    expect(prisma.studentOrganisation.deleteMany).toHaveBeenCalledWith({
      where: { studentId: 'stu-1', organisationId: 'org-mts' },
    });
    expect(invalidate).toHaveBeenCalledWith('student:stu-1:dashboard');
  });

  it('is idempotent: leaving when not enrolled is fine', async () => {
    mock(prisma.organisation.count).mockResolvedValue(1);
    mock(prisma.studentOrganisation.deleteMany).mockResolvedValue({ count: 0 });
    await expect(leaveInstitute('stu-1', 'org-mts')).resolves.toBeUndefined();
  });
});

describe('institute-access rules', () => {
  const enrolled = { studentOrganisations: { some: { studentId: 's1' } } };

  it('a batch needs batch membership AND enrolment in its institute (legacy no-institute batches allowed)', () => {
    expect(visibleBatchWhere('s1')).toEqual({
      students: { some: { studentId: 's1' } },
      OR: [{ organisationId: null }, { organisation: enrolled }],
    });
  });

  it('a test is visible only through a visible batch — never "batchless, so everyone"', () => {
    const where = visibleTestWhere('s1');
    expect(where).toEqual({ batch: visibleBatchWhere('s1') });
    expect(JSON.stringify(where)).not.toContain('"batchId":null');
  });

  it("attempt history is the student's own, minus institutes they have left", () => {
    expect(visibleAttemptWhere('s1')).toEqual({
      studentId: 's1',
      test: {
        OR: [{ batchId: null }, { batch: { organisationId: null } }, { batch: { organisation: enrolled } }],
      },
    });
  });

  it('maps the institute label, or null for legacy data', () => {
    expect(toInstituteRef({ id: 'o', name: 'MTS', slug: 'mts' })).toEqual({ id: 'o', name: 'MTS', slug: 'mts' });
    expect(toInstituteRef(null)).toBeNull();
    expect(toInstituteRef(undefined)).toBeNull();
  });
});
