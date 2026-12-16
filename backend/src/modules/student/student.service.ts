import { prisma } from '../../lib/prisma';
import { expireStudentOverdueAttempts } from '../attempts/attempts.service';
import { attemptDeadline } from '../attempts/attempt-window';
import { NotFoundError, ForbiddenError } from '../../shared/errors';
import {
  visibleBatchWhere,
  visibleAttemptWhere,
  instituteRefSelect,
  toInstituteRef,
} from './institute-access';

const batchInclude = {
  teacher: { select: { username: true } },
  organisation: instituteRefSelect,
  _count: { select: { students: true, tests: true } },
} as const;

export async function listStudentBatches(studentId: string) {
  const enrollments = await prisma.batchStudent.findMany({
    where: { studentId, batch: visibleBatchWhere(studentId) },
    include: { batch: { include: batchInclude } },
    orderBy: { joinedAt: 'asc' },
  });

  return enrollments.map((e) => ({
    id: e.batch.id,
    name: e.batch.name,
    teacherUsername: e.batch.teacher.username,
    studentCount: e.batch._count.students,
    testCount: e.batch._count.tests,
    joinedAt: e.joinedAt.toISOString(),
    institute: toInstituteRef(e.batch.organisation),
  }));
}

export async function getStudentBatch(batchId: string, studentId: string) {
  // Same visibility rule as the list: in the batch AND enrolled in its
  // institute. One error for both cases, so a batch id reveals nothing.
  const enrollment = await prisma.batchStudent.findFirst({
    where: { batchId, studentId, batch: visibleBatchWhere(studentId) },
    include: { batch: { include: batchInclude } },
  });
  if (!enrollment) throw new ForbiddenError('You are not enrolled in this batch');

  const { batch } = enrollment;
  return {
    id: batch.id,
    name: batch.name,
    teacherUsername: batch.teacher.username,
    studentCount: batch._count.students,
    testCount: batch._count.tests,
    joinedAt: enrollment.joinedAt.toISOString(),
    institute: toInstituteRef(batch.organisation),
  };
}

export async function getStudentProfile(studentId: string) {
  const student = await prisma.student.findUnique({ where: { id: studentId } });
  if (!student) throw new NotFoundError('Student not found');

  return {
    id: student.id,
    username: student.username,
    fullName: student.fullName,
    phone: student.phone,
    email: student.email,
    role: 'STUDENT' as const,
    createdAt: student.createdAt.toISOString(),
    updatedAt: student.updatedAt.toISOString(),
  };
}

export async function listStudentAttempts(studentId: string) {
  // An attempt whose time ran out while the student was away is closed and
  // scored here, so it shows up as a result instead of vanishing.
  await expireStudentOverdueAttempts(studentId);
  const attempts = await prisma.attempt.findMany({
    where: { ...visibleAttemptWhere(studentId), status: { in: ['SUBMITTED', 'EXPIRED'] } },
    include: {
      test: {
        select: {
          name: true,
          scheduledAt: true,
          durationMinutes: true,
          _count: { select: { testQuestions: true } },
          batch: { select: { organisation: instituteRefSelect } },
        },
      },
    },
    orderBy: { submittedAt: 'desc' },
  });

  return attempts.map((a) => ({
    id: a.id,
    studentId: a.studentId,
    testId: a.testId,
    startedAt: a.startedAt.toISOString(),
    submittedAt: a.submittedAt?.toISOString() ?? null,
    status: a.status,
    score: a.score,
    correctCount: a.correctCount,
    wrongCount: a.wrongCount,
    unattemptedCount: a.unattemptedCount,
    deadline: attemptDeadline(a, a.test).toISOString(),
    isLate: a.isLate,
    testName: a.test.name,
    questionCount: a.test._count.testQuestions,
    institute: toInstituteRef(a.test.batch?.organisation),
  }));
}
