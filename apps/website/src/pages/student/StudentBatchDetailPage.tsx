import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getStudentBatch } from '../../lib/student.api';
import { ROUTES } from '../../routes';
import { InstitutePrefix } from '../../components/InstitutePrefix';

export default function StudentBatchDetailPage() {
  const { batchId } = useParams<{ batchId: string }>();

  const { data, isLoading, error } = useQuery({
    queryKey: ['student-batch', batchId],
    queryFn: () => getStudentBatch(batchId!),
    enabled: !!batchId,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="notice notice-error">
        Failed to load batch.
      </div>
    );
  }

  const joined = new Date(data.joinedAt).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="max-w-lg">
      <Link
        to={ROUTES.STUDENT_BATCHES}
        className="mb-3 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-700 dark:text-ink-400 dark:hover:text-ink-200"
      >
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        All Batches
      </Link>

      <h1 className="page-title mb-6"><InstitutePrefix institute={data.institute} />{data.name}</h1>

      <div className="card p-5 sm:p-6">
        <dl className="space-y-4">
          {data.institute && (
            <div className="flex justify-between border-b border-ink-50 pb-4 dark:border-ink-700">
              <dt className="text-sm text-ink-500 dark:text-ink-400">Institute</dt>
              <dd className="text-sm font-semibold text-ink-800 dark:text-ink-100">
                {data.institute.name} <span className="font-normal text-ink-400">@{data.institute.slug}</span>
              </dd>
            </div>
          )}
          <div className="flex justify-between border-b border-ink-50 pb-4 dark:border-ink-700">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Batch Name</dt>
            <dd className="text-sm font-semibold text-ink-800 dark:text-ink-100">{data.name}</dd>
          </div>
          <div className="flex justify-between border-b border-ink-50 pb-4 dark:border-ink-700">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Teacher</dt>
            <dd className="text-sm font-semibold text-ink-800 dark:text-ink-100">{data.teacherUsername}</dd>
          </div>
          <div className="flex justify-between border-b border-ink-50 pb-4 dark:border-ink-700">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Total Students</dt>
            <dd className="text-sm font-semibold text-ink-800 dark:text-ink-100">{data.studentCount}</dd>
          </div>
          <div className="flex justify-between border-b border-ink-50 pb-4 dark:border-ink-700">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Tests</dt>
            <dd className="text-sm font-semibold text-ink-800 dark:text-ink-100">{data.testCount}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Joined</dt>
            <dd className="text-sm font-semibold text-ink-800 dark:text-ink-100">{joined}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
