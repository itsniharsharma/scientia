import { useQuery } from '@tanstack/react-query';
import { listScheduledTests } from '../../lib/attempts.api';
import { PageHeader } from '../../components/ui/PageHeader';
import { ErrorNotice, LoadingState } from '../../components/ui/EmptyState';
import { TestsListBody } from './TestsListBody';

export default function UpcomingTestsPage() {
  const { data: tests, isLoading, error } = useQuery({
    queryKey: ['student-tests'],
    queryFn: listScheduledTests,
  });

  return (
    <div>
      <PageHeader title="Tests" subtitle="Every test scheduled for your batches, across all your institutes." />
      {isLoading && <LoadingState label="Loading tests…" />}
      {error && <ErrorNotice>Couldn’t load your tests. Please refresh the page.</ErrorNotice>}
      {tests && <TestsListBody tests={tests} />}
    </div>
  );
}
