// What a student can see, in one place. Every student-facing query (batches,
// upcoming tests, test start, attempt history, dashboard) builds its `where`
// from these, so the rule cannot drift between screens.
//
// The rule: an institute's batches and tests reach a student only while the
// student is enrolled in that institute (StudentOrganisation). Leaving an
// institute deletes nothing — batch membership, attempts and results stay in
// the database and reappear if the student rejoins.
//
// Legacy data created before institutes existed (a batch with no
// institute) stays visible to the students already in it.
import type { Prisma } from '@prisma/client';
import type { InstituteRefDto } from '@scientia/types';

function enrolledIn(studentId: string): Prisma.OrganisationWhereInput {
  return { studentOrganisations: { some: { studentId } } };
}

/** Batches the student is in, whose institute they are enrolled in. */
export function visibleBatchWhere(studentId: string): Prisma.BatchWhereInput {
  return {
    students: { some: { studentId } },
    OR: [{ organisationId: null }, { organisation: enrolledIn(studentId) }],
  };
}

/** Tests the student may see and start: scheduled into a visible batch.
 * A test with no batch reaches no student — it used to reach every student
 * on the platform, across institutes. */
export function visibleTestWhere(studentId: string): Prisma.TestWhereInput {
  return { batch: visibleBatchWhere(studentId) };
}

/** The student's own attempts that belong in their history: everything
 * except tests of an institute they have since left. Batch membership is
 * not required — a result stays visible after a teacher moves the student
 * out of the batch, as before. */
export function visibleAttemptWhere(studentId: string): Prisma.AttemptWhereInput {
  return {
    studentId,
    test: {
      OR: [
        { batchId: null },
        { batch: { organisationId: null } },
        { batch: { organisation: enrolledIn(studentId) } },
      ],
    },
  };
}

/** Prisma `select` for the institute label, and its DTO mapping. */
export const instituteRefSelect = { select: { id: true, name: true, slug: true } } as const;

export function toInstituteRef(
  org: { id: string; name: string; slug: string } | null | undefined,
): InstituteRefDto | null {
  return org ? { id: org.id, name: org.name, slug: org.slug } : null;
}
