import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { listStudentAttempts } from '../../lib/student.api';
import { ROUTES } from '../../routes';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState, ErrorNotice, LoadingState } from '../../components/ui/EmptyState';
import { AttemptCard } from '../../components/student/TestCards';

export default function RecentTestsPage() {
  const { data: attempts, isLoading, error } = useQuery({
    queryKey: ['student-attempts'],
    queryFn: listStudentAttempts,
  });

  const scored = (attempts ?? []).filter((a) => a.score !== null);
  const best = scored.length ? Math.max(...scored.map((a) => a.score!)) : null;
  const avg = scored.length ? Math.round((scored.reduce((s, a) => s + a.score!, 0) / scored.length) * 10) / 10 : null;

  return (
    <div>
      <PageHeader title="Results" subtitle="Every test you’ve written, newest first." />
      {isLoading && <LoadingState label="Loading results…" />}
      {error && <ErrorNotice>Couldn’t load your results. Please refresh the page.</ErrorNotice>}

      {attempts && attempts.length === 0 && (
        <EmptyState
          icon="chart"
          title="No results yet"
          body="Your score and a full review will appear here after you finish a test."
          action={<Link to={ROUTES.STUDENT_UPCOMING_TESTS} className="btn btn-primary">See your tests</Link>}
        />
      )}

      {attempts && attempts.length > 0 && (
        <>
          <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
            <StatCard label="Tests written" value={attempts.length} />
            <StatCard label="Average score" value={avg ?? '—'} />
            <StatCard label="Best score" value={best ?? '—'} tone="green" />
          </div>
          <div className="flex flex-col gap-3">
            {attempts.map((a) => (
              <AttemptCard key={a.id} attempt={a} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
