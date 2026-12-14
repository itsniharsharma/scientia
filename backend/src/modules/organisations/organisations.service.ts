import { prisma } from '../../lib/prisma';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors';
import type {
  RegisterOrganisationInput,
  AssignStudentToOrganisationInput,
  UpdateOrganisationStudentInput,
} from '@scientia/validators';
import type {
  InstituteDirectoryEntryDto,
  OrganisationDto,
  OrganisationMembershipDto,
  StudentOrganisationDto,
} from '@scientia/types';
import { Prisma } from '@prisma/client';
import { toSchoolSlug } from './school-handle';
import { invalidate, CACHE_KEYS } from '../../shared/cache';

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function normalizeOrganisationName(name: string): string {
  return name.trim().toLowerCase();
}

// Shared authorization gate: verifies the given teacher is actually a member
// of the given organisation and returns that organisation. Every
// organisation-scoped teacher action must call this before touching data —
// never trust a client-supplied organisationId as proof of authorization by
// itself. Returning the organisation (fetched in the same query via the
// relation) lets callers avoid a second round-trip just to read its name.
export async function requireTeacherOrgMember(
  teacherId: string,
  organisationId: string,
): Promise<{ id: string; name: string }> {
  const membership = await prisma.teacherOrganisation.findUnique({
    where: { teacherId_organisationId: { teacherId, organisationId } },
    include: { organisation: { select: { id: true, name: true } } },
  });
  if (!membership) {
    throw new ForbiddenError('You are not authorized for this school');
  }
  return membership.organisation;
}

function toOrganisationDto(o: { id: string; name: string; slug: string; createdAt: Date }): OrganisationDto {
  return { id: o.id, name: o.name, slug: o.slug, createdAt: o.createdAt.toISOString() };
}

// ─── Service Functions ────────────────────────────────────────────────────────

export async function registerOrganisation(
  data: RegisterOrganisationInput,
): Promise<OrganisationDto> {
  const name = data.name.trim();
  const normalizedName = normalizeOrganisationName(name);
  // The validator guarantees the name has letters/digits, so the slug is never empty.
  const slug = toSchoolSlug(name);

  let organisation;
  try {
    organisation = await prisma.organisation.create({
      data: { name, normalizedName, slug },
    });
  } catch (err) {
    // Unique on normalizedName or slug: "St. Xavier's" and "St Xaviers" would
    // share a slug, and with it every teacher login ID, so the second is refused.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ConflictError('A school with this name already exists');
    }
    throw err;
  }

  return toOrganisationDto(organisation);
}

// Public institute directory (Institutes page, Join Community): every
// institute with its size. Names and counts only — nothing private.
export async function listInstituteDirectory(onlyId?: string): Promise<InstituteDirectoryEntryDto[]> {
  const organisations = await prisma.organisation.findMany({
    where: onlyId ? { id: onlyId } : undefined,
    select: {
      id: true,
      name: true,
      slug: true,
      createdAt: true,
      _count: { select: { teacherOrganisations: true, studentOrganisations: true } },
    },
    orderBy: { name: 'asc' },
  });
  return organisations.map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    createdAt: o.createdAt.toISOString(),
    teacherCount: o._count.teacherOrganisations,
    studentCount: o._count.studentOrganisations,
  }));
}

// Public listing — used to populate the teacher-signup organisation dropdown
// before the teacher has an account. Organisation names are not sensitive.
export async function listOrganisations(): Promise<OrganisationDto[]> {
  const organisations = await prisma.organisation.findMany({
    select: { id: true, name: true, slug: true, createdAt: true },
    orderBy: { name: 'asc' },
  });
  return organisations.map(toOrganisationDto);
}

export async function listMyOrganisations(
  teacherId: string,
): Promise<OrganisationMembershipDto[]> {
  const memberships = await prisma.teacherOrganisation.findMany({
    where: { teacherId },
    include: { organisation: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: 'asc' },
  });

  return memberships.map((m) => ({
    organisationId: m.organisation.id,
    organisationName: m.organisation.name,
    organisationSlug: m.organisation.slug,
    joinedAt: m.createdAt.toISOString(),
  }));
}

export async function assignStudentToOrganisation(
  organisationId: string,
  teacherId: string,
  data: AssignStudentToOrganisationInput,
): Promise<StudentOrganisationDto> {
  const [organisation, student] = await Promise.all([
    requireTeacherOrgMember(teacherId, organisationId),
    prisma.student.findUnique({ where: { username: data.username.trim().toLowerCase() } }),
  ]);
  if (!student) throw new NotFoundError(`No student found with username "${data.username}"`);

  let assignment;
  try {
    assignment = await prisma.studentOrganisation.create({
      data: { studentId: student.id, organisationId, assignedByTeacherId: teacherId },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ConflictError('Student is already assigned to this school');
    }
    throw err;
  }

  await invalidate(CACHE_KEYS.studentDashboard(student.id));

  return {
    studentId: student.id,
    username: student.username,
    fullName: student.fullName,
    phone: student.phone,
    email: student.email,
    organisationId: organisation.id,
    organisationName: organisation.name,
    assignedByTeacherId: teacherId,
    createdAt: assignment.createdAt.toISOString(),
  };
}

export async function listOrganisationStudents(
  organisationId: string,
  teacherId: string,
): Promise<StudentOrganisationDto[]> {
  // Read together; nothing is returned unless the membership check passes.
  const [organisation, assignments] = await Promise.all([
    requireTeacherOrgMember(teacherId, organisationId),
    prisma.studentOrganisation.findMany({
      where: { organisationId },
      include: { student: { select: { id: true, username: true, fullName: true, phone: true, email: true } } },
      // Newest first, so a student the teacher just added is at the top.
      orderBy: [{ createdAt: 'desc' }, { studentId: 'asc' }],
    }),
  ]);

  return assignments.map((a) => ({
    studentId: a.student.id,
    username: a.student.username,
    fullName: a.student.fullName,
    phone: a.student.phone,
    email: a.student.email,
    organisationId: organisation.id,
    organisationName: organisation.name,
    assignedByTeacherId: a.assignedByTeacherId,
    createdAt: a.createdAt.toISOString(),
  }));
}

// A teacher corrects the name, phone or email of a student in their school.
// The membership check runs first; the update only matches a student who is
// in this school, so a teacher cannot edit anyone else's account.
export async function updateOrganisationStudent(
  organisationId: string,
  teacherId: string,
  studentId: string,
  data: UpdateOrganisationStudentInput,
): Promise<StudentOrganisationDto> {
  const organisation = await requireTeacherOrgMember(teacherId, organisationId);

  let student;
  try {
    student = await prisma.student.update({
      where: { id: studentId, studentOrganisations: { some: { organisationId } } },
      data: { fullName: data.fullName, phone: data.phone, email: data.email },
      select: {
        id: true,
        username: true,
        fullName: true,
        phone: true,
        email: true,
        studentOrganisations: {
          where: { organisationId },
          select: { assignedByTeacherId: true, createdAt: true },
        },
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') throw new NotFoundError('This student is not in your school');
      if (err.code === 'P2002') {
        const target = String((err.meta as { target?: unknown } | undefined)?.target ?? '');
        throw new ConflictError(
          target.includes('email')
            ? 'Another account already uses this email'
            : 'Another account already uses this phone number',
        );
      }
    }
    throw err;
  }

  await invalidate(CACHE_KEYS.studentDashboard(studentId));

  const membership = student.studentOrganisations[0];
  return {
    studentId: student.id,
    username: student.username,
    fullName: student.fullName,
    phone: student.phone,
    email: student.email,
    organisationId: organisation.id,
    organisationName: organisation.name,
    assignedByTeacherId: membership.assignedByTeacherId,
    createdAt: membership.createdAt.toISOString(),
  };
}

// Takes a student out of the teacher's school and out of every batch of that
// school. Their attempts and results are kept.
export async function removeStudentFromOrganisation(
  organisationId: string,
  teacherId: string,
  studentId: string,
): Promise<void> {
  // The batch owners (for their caches) are read alongside the check.
  const [, batches] = await Promise.all([
    requireTeacherOrgMember(teacherId, organisationId),
    prisma.batch.findMany({
      where: { organisationId, students: { some: { studentId } } },
      select: { teacherId: true },
    }),
  ]);

  const [removed] = await prisma.$transaction([
    prisma.studentOrganisation.deleteMany({ where: { studentId, organisationId } }),
    prisma.batchStudent.deleteMany({ where: { studentId, batch: { organisationId } } }),
  ]);
  if (removed.count === 0) throw new NotFoundError('This student is not in your school');

  const teachers = [...new Set(batches.map((b) => b.teacherId))];
  await invalidate(CACHE_KEYS.studentDashboard(studentId), ...teachers.map((t) => CACHE_KEYS.teacherBatches(t)));
}

// Student-facing — always scoped to the authenticated student's own id.
// There is no parameter here that lets a caller ask for another student's
// organisations; the id comes from the verified JWT (req.user.userId), never
// from the request body/params.
export async function listMyStudentOrganisations(
  studentId: string,
): Promise<OrganisationMembershipDto[]> {
  const assignments = await prisma.studentOrganisation.findMany({
    where: { studentId },
    include: { organisation: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: 'asc' },
  });

  return assignments.map((a) => ({
    organisationId: a.organisation.id,
    organisationName: a.organisation.name,
    organisationSlug: a.organisation.slug,
    joinedAt: a.createdAt.toISOString(),
  }));
}
