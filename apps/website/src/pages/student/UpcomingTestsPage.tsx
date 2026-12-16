import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { listScheduledTests } from '../../lib/attempts.api';
import { PageHeader } from '../../components/ui/PageHeader';
import { ErrorNotice, LoadingState } from '../../components/ui/EmptyState';
import { TestsListBody, type TestsTab } from './TestsListBody';

const TAB_IDS: readonly TestsTab[] = ['now', 'upcoming', 'missed', 'done'];

export default function UpcomingTestsPage() {
  // ?tab=missed opens that tab (the dashboard's "All missed" link).
  const tab = useSearchParams()[0].get('tab');
  const initialTab = TAB_IDS.find((t) => t === tab);
  const { data: tests, isLoading, error } = useQuery({
    queryKey: ['student-tests'],
    queryFn: listScheduledTests,
  });

  return (
    <div>
      <PageHeader title="Tests" subtitle="Every test scheduled for your batches, across all your institutes." />
      {isLoading && <LoadingState label="Loading tests…" />}
      {error && <ErrorNotice>Couldn’t load your tests. Please refresh the page.</ErrorNotice>}
      {tests && <TestsListBody tests={tests} initialTab={initialTab} />}
    </div>
  );
}
