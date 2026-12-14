import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getStudentDashboard } from '../../lib/attempts.api';
import { ROUTES } from '../../routes';
import { useAuthStore } from '../../store/auth.store';
import type { ScheduledTestDto } from '../../types/attempt';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState, ErrorNotice, LoadingState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { AttemptCard, ScheduledTestCard, testState } from '../../components/student/TestCards';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** The test happening right now gets the top of the page. */
function LiveBanner({ test }: { test: ScheduledTestDto }) {
  const inProgress = test.attemptStatus === 'IN_PROGRESS';
  return (
    <div className="relative overflow-hidden rounded-xl bg-ink-950 p-5 text-white ring-1 ring-inset ring-transparent sm:p-6 dark:bg-ink-900 dark:ring-ink-800">
      <div aria-hidden="true" className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-brand-600/30 blur-3xl" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-brand-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-400" />
            </span>
            {inProgress ? 'You’re in the middle of a test' : 'Live now'}
          </p>
          <h2 className="mt-2 truncate font-display text-xl font-bold sm:text-2xl">{test.name}</h2>
          <p className="mt-1 text-sm text-ink-300">
            {test.questionCount} questions · ends at {time(test.endsAt)}
            {test.institute && ` · @${test.institute.slug}`}
          </p>
        </div>
        <Link
          to={ROUTES.STUDENT_TEST_INSTRUCTIONS(test.id)}
          className="btn btn-lg shrink-0 bg-white text-ink-900 hover:bg-ink-100"
        >
          {inProgress ? 'Continue test' : 'Start test'}
          <Icon name="arrowRight" size={17} />
        </Link>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, error } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: getStudentDashboard,
  });

  const fullName = user && 'fullName' in user && user.fullName ? user.fullName : '';
  const firstName = fullName.split(' ')[0] || (user?.username ?? '');

  if (isLoading) return <LoadingState label="Loading your dashboard…" />;
  if (error || !data) return <ErrorNotice>Couldn’t load your dashboard. Please refresh the page.</ErrorNotice>;

  const { upcomingTests, recentAttempts, stats } = data;
  const live = upcomingTests.filter((t) => {
    const s = testState(t);
    return s === 'live' || s === 'in-progress';
  });
  const later = upcomingTests.filter((t) => !live.includes(t) && testState(t) === 'upcoming');

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-ink-500 dark:text-ink-400">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <h1 className="page-title mt-1">
          {greeting()}
          {firstName && `, ${firstName}`}
        </h1>
      </div>

      {live.length > 0 && (
        <div className="space-y-3">
          {live.map((t) => (
            <LiveBanner key={t.id} test={t} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <StatCard label="Tests written" value={stats.totalAttempts} />
        <StatCard label="Average" value={stats.averageScore ?? '—'} />
        <StatCard label="Coming up" value={later.length} />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Coming up</h2>
            <Link to={ROUTES.STUDENT_UPCOMING_TESTS} className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
              All tests
            </Link>
          </div>
          {later.length === 0 ? (
            <EmptyState
              compact
              icon="calendar"
              title="Nothing scheduled"
              body="New tests from your teachers will appear here."
            />
          ) : (
            <div className="flex flex-col gap-3">
              {later.slice(0, 4).map((t) => (
                <ScheduledTestCard key={t.id} test={t} />
              ))}
            </div>
          )}
        </section>

        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Recent results</h2>
            <Link to={ROUTES.STUDENT_RECENT_TESTS} className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
              All results
            </Link>
          </div>
          {recentAttempts.length === 0 ? (
            <EmptyState compact icon="chart" title="No results yet" body="Finish a test to see your score here." />
          ) : (
            <div className="flex flex-col gap-3">
              {recentAttempts.slice(0, 4).map((a) => (
                <AttemptCard key={a.id} attempt={a} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
