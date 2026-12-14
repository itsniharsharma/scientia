import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { listStudentBatches } from '../../lib/student.api';
import { ROUTES } from '../../routes';
import { PageHeader } from '../../components/ui/PageHeader';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function StudentBatchesPage() {
  const { data: batches = [], isLoading, error } = useQuery({
    queryKey: ['student-batches'],
    queryFn: listStudentBatches,
  });

  if (isLoading) return <LoadingState label="Loading batches" />;
  if (error) return <div className="notice notice-error">Couldn’t load your batches. Please refresh.</div>;

  return (
    <div>
      <PageHeader title="Batches" subtitle="The batches you’re enrolled in." />

      {batches.length === 0 ? (
        <EmptyState icon="users" title="Not in a batch yet" body="Your teacher adds you to a batch. Its tests will show up here." />
      ) : (
        <div className="list-stack sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {batches.map((batch) => (
            <Link
              key={batch.id}
              to={ROUTES.STUDENT_BATCH(batch.id)}
              className="card card-hover group flex items-center gap-3.5 p-4 sm:block sm:p-5"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 sm:mb-4 sm:h-10 sm:w-10 dark:bg-brand-950/50 dark:text-brand-400">
                <Icon name="users" size={19} />
              </span>
              <div className="min-w-0 flex-1">
                {batch.institute && (
                  <p className="truncate text-xs font-semibold text-brand-700 dark:text-brand-400" title={batch.institute.name}>
                    @{batch.institute.slug}
                  </p>
                )}
                <h3 className="mt-0.5 truncate font-display text-[15px] font-bold text-ink-900 sm:text-base dark:text-white">
                  {batch.name}
                </h3>
                <p className="mt-1 truncate text-xs text-ink-500 dark:text-ink-400">
                  {plural(batch.testCount, 'test')} · {plural(batch.studentCount, 'student')} · {batch.teacherUsername}
                </p>
              </div>
              <Icon name="chevronRight" size={18} className="shrink-0 text-ink-300 sm:hidden dark:text-ink-600" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
