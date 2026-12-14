import { Prisma } from '@prisma/client';
// Join Community: a student discovers institutes and joins or leaves them.
//
// One global student account; enrolment is the StudentOrganisation row,
// whose composite id (studentId, organisationId) makes a duplicate
// enrolment impossible even under concurrent requests. Both operations are
// idempotent: joining twice or leaving twice is not an error.
//
// The student id always comes from the verified session, never the request,
// and the institute id from the URL is checked against the database before
// anything is written.
import { prisma } from '../../lib/prisma';
import { NotFoundError } from '../../shared/errors';
import { invalidate, CACHE_KEYS } from '../../shared/cache';
import { listInstituteDirectory } from '../organisations/organisations.service';
import type { CommunityInstituteDto } from '@scientia/types';

export async function listCommunityInstitutes(
  studentId: string,
  onlyId?: string,
): Promise<CommunityInstituteDto[]> {
  const [directory, enrolments] = await Promise.all([
    listInstituteDirectory(onlyId),
    prisma.studentOrganisation.findMany({
      where: { studentId, ...(onlyId ? { organisationId: onlyId } : {}) },
      select: { organisationId: true, createdAt: true },
    }),
  ]);
  const joinedAt = new Map(enrolments.map((e) => [e.organisationId, e.createdAt.toISOString()]));

  return directory.map((inst) => ({
    ...inst,
    joined: joinedAt.has(inst.id),
    joinedAt: joinedAt.get(inst.id) ?? null,
  }));
}

async function getCommunityInstitute(studentId: string, organisationId: string) {
  const [found] = await listCommunityInstitutes(studentId, organisationId);
  if (!found) throw new NotFoundError('Institute not found');
  return found;
}

export async function joinInstitute(
  studentId: string,
  organisationId: string,
): Promise<CommunityInstituteDto> {
  // ON CONFLICT DO NOTHING: if already enrolled (double click, two tabs, a
  // teacher added them) the end state is what was asked for. An existing
  // enrolment is left untouched — including who added the student. An
  // unknown institute fails the foreign key: no separate existence check.
  try {
    await prisma.studentOrganisation.createMany({
      // assignedByTeacherId null = the student joined themselves.
      data: [{ studentId, organisationId, assignedByTeacherId: null }],
      skipDuplicates: true,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
      throw new NotFoundError('Institute not found');
    }
    throw err;
  }

  await invalidate(CACHE_KEYS.studentDashboard(studentId));
  return getCommunityInstitute(studentId, organisationId);
}

export async function leaveInstitute(studentId: string, organisationId: string): Promise<void> {
  // Only the enrolment row goes. Batch memberships, attempts and results are
  // untouched; they are hidden while not enrolled and come back on rejoining.
  const { count } = await prisma.studentOrganisation.deleteMany({ where: { studentId, organisationId } });
  // Nothing removed: either not enrolled (fine, already the asked-for state)
  // or no such institute — only then is the extra check needed.
  if (count === 0 && (await prisma.organisation.count({ where: { id: organisationId } })) === 0) {
    throw new NotFoundError('Institute not found');
  }

  await invalidate(CACHE_KEYS.studentDashboard(studentId));
}
