import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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

// Wide laptop and up (1280px+): two sections in view, the next one peeking in at the edge.
const LANE_ITEM = 'min-w-0 xl:w-[calc((100%-5.5rem)/2)] xl:shrink-0';

/**
 * The dashboard's sections in one chain. Phone, tablet and small laptop: stacked, top to bottom.
 * Wide laptop (1280px+): side by side in a row that slides sideways (trackpad,
 * shift+wheel or the arrow button), snapping to the start or the end.
 */
function SectionLane({ children, nextBadge }: { children: ReactNode; nextBadge: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ scrollable: false, start: true, end: true });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const next = { scrollable: max > 4, start: el.scrollLeft <= 4, end: el.scrollLeft >= max - 4 };
      setPos((p) => (p.scrollable === next.scrollable && p.start === next.start && p.end === next.end ? p : next));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, []);

  // Fade the peeking section so it reads as "more this way".
  const fade = '3.5rem';
  const mask = !pos.scrollable
    ? undefined
    : pos.start
      ? `linear-gradient(to right, #000 calc(100% - ${fade}), rgb(0 0 0 / 0.3) calc(100% - 1.5rem), transparent)`
      : pos.end
        ? `linear-gradient(to left, #000 calc(100% - ${fade}), transparent)`
        : `linear-gradient(to right, transparent, #000 ${fade}, #000 calc(100% - ${fade}), transparent)`;
  const style: CSSProperties | undefined = mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined;

  const slide = (toEnd: boolean) => {
    const el = ref.current;
    if (!el) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: toEnd ? el.scrollWidth : 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  const arrow =
    'absolute -top-1.5 z-10 hidden h-9 w-9 items-center justify-center rounded-full border border-ink-200 bg-white text-ink-700 shadow-card transition hover:border-ink-300 hover:text-ink-950 xl:flex dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200 dark:hover:text-white';

  return (
    <div className="relative">
      <div
        ref={ref}
        style={style}
        className="flex flex-col gap-8 [scrollbar-width:none] xl:-mx-2 xl:-my-2 xl:snap-x xl:snap-mandatory xl:scroll-px-2 xl:flex-row xl:items-start xl:overflow-x-auto xl:px-2 xl:py-2 [&::-webkit-scrollbar]:hidden xl:[&>*:first-child]:snap-start xl:[&>*:last-child]:snap-end"
      >
        {children}
      </div>
      {pos.scrollable && !pos.end && (
        <button type="button" onClick={() => slide(true)} aria-label="Show missed tests" className={`${arrow} right-0`}>
          <Icon name="arrowRight" size={17} />
          {nextBadge > 0 && (
            <span className="tabular absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white dark:ring-ink-950">
              {nextBadge}
            </span>
          )}
        </button>
      )}
      {pos.scrollable && pos.end && (
        <button type="button" onClick={() => slide(false)} aria-label="Back to upcoming tests" className={`${arrow} left-0`}>
          <Icon name="arrowLeft" size={17} />
        </button>
      )}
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
  // Older cached dashboards have no missed list.
  const missed = data.missedTests ?? [];
  const missedCount = data.missedCount ?? missed.length;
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

      <div className="stat-row">
        <StatCard label="Tests written" value={stats.totalAttempts} />
        <StatCard label="Average" value={stats.averageScore ?? '—'} />
        <StatCard label="Coming up" value={later.length} />
      </div>

      <SectionLane nextBadge={missedCount}>
        <section className={LANE_ITEM}>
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
            <div className="list-stack">
              {later.slice(0, 4).map((t) => (
                <ScheduledTestCard key={t.id} test={t} />
              ))}
            </div>
          )}
        </section>

        <section className={LANE_ITEM}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Recent results</h2>
            <Link to={ROUTES.STUDENT_RECENT_TESTS} className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
              All results
            </Link>
          </div>
          {recentAttempts.length === 0 ? (
            <EmptyState compact icon="chart" title="No results yet" body="Finish a test to see your score here." />
          ) : (
            <div className="list-stack">
              {recentAttempts.slice(0, 4).map((a) => (
                <AttemptCard key={a.id} attempt={a} />
              ))}
            </div>
          )}
        </section>

        <section className={LANE_ITEM}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="section-title flex items-center gap-2">
              Missed
              {missedCount > 0 && (
                <span className="rounded-full bg-red-50 px-1.5 py-px text-[11px] font-semibold tabular text-red-700 dark:bg-red-950/50 dark:text-red-300">
                  {missedCount}
                </span>
              )}
            </h2>
            {missedCount > 0 && (
              <Link to={`${ROUTES.STUDENT_UPCOMING_TESTS}?tab=missed`} className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
                All missed
              </Link>
            )}
          </div>
          {missed.length === 0 ? (
            <EmptyState compact icon="checkCircle" title="Nothing missed" body="You’ve written every test so far." />
          ) : (
            <div className="list-stack">
              {missed.map((t) => (
                <ScheduledTestCard key={t.id} test={t} />
              ))}
            </div>
          )}
        </section>
      </SectionLane>
    </div>
  );
}
