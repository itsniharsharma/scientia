import { useMemo, useState } from 'react';
import type { ScheduledTestDto } from '../../types/attempt';
import { ScheduledTestCard, testState } from '../../components/student/TestCards';
import { EmptyState } from '../../components/ui/EmptyState';
import type { IconName } from '../../components/ui/Icon';

export type TestsTab = 'now' | 'upcoming' | 'missed' | 'done';

const TABS: { id: TestsTab; label: string; short?: string }[] = [
  { id: 'now', label: 'Live now', short: 'Live' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'missed', label: 'Missed' },
  { id: 'done', label: 'Finished' },
];

const EMPTY: Record<TestsTab, { icon: IconName; title: string; body: string }> = {
  now: {
    icon: 'calendar',
    title: 'Nothing live right now',
    body: 'When your teacher schedules a test for your batch, it appears here.',
  },
  upcoming: {
    icon: 'calendar',
    title: 'No tests scheduled',
    body: 'When your teacher schedules a test for your batch, it appears here.',
  },
  missed: {
    icon: 'checkCircle',
    title: 'No missed tests',
    body: 'A test that ends before you start it shows up here. You can still write it for practice.',
  },
  done: {
    icon: 'chart',
    title: 'No finished tests yet',
    body: 'Tests you finish will show up here with your score.',
  },
};

/** Tests split into tabs: happening now, coming up, missed, finished. */
export function TestsListBody({ tests, initialTab }: { tests: ScheduledTestDto[]; initialTab?: TestsTab }) {
  const groups = useMemo(() => {
    const g: Record<TestsTab, ScheduledTestDto[]> = { now: [], upcoming: [], missed: [], done: [] };
    for (const t of tests) {
      const s = testState(t);
      if (s === 'live' || s === 'in-progress') g.now.push(t);
      else if (s === 'upcoming') g.upcoming.push(t);
      else if (s === 'missed') g.missed.push(t);
      else g.done.push(t);
    }
    g.upcoming.sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
    // Most recently missed first.
    g.missed.sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt));
    return g;
  }, [tests]);
  const [filter, setFilter] = useState<TestsTab>(() => initialTab ?? (groups.now.length > 0 ? 'now' : 'upcoming'));
  const list = groups[filter];
  const empty = EMPTY[filter];

  return (
    <>
      {/* Four tabs fit a phone; the scroll is only a fallback for very narrow screens. */}
      <div className="mb-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div role="tablist" className="flex w-full min-w-max gap-0.5 border-b border-ink-100 sm:gap-1 dark:border-ink-800">
          {TABS.map((t) => {
            const active = filter === t.id;
            // Missed tests are the one count that asks for action: red.
            const alert = t.id === 'missed' && groups.missed.length > 0;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(t.id)}
                className={[
                  '-mb-px flex flex-1 items-center justify-center gap-1 whitespace-nowrap border-b-2 px-1.5 pb-3 pt-1 text-[13px] font-semibold transition-colors sm:flex-none sm:gap-2 sm:px-3 sm:text-sm',
                  active
                    ? 'border-brand-700 text-ink-900 dark:border-brand-400 dark:text-white'
                    : 'border-transparent text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200',
                ].join(' ')}
              >
                {t.short ? (
                  <>
                    <span className="sm:hidden">{t.short}</span>
                    <span className="hidden sm:inline">{t.label}</span>
                  </>
                ) : (
                  t.label
                )}
                <span
                  className={`rounded-full px-1 py-px text-[10px] tabular sm:px-1.5 sm:text-[11px] ${
                    alert
                      ? active
                        ? 'bg-red-600 text-white dark:bg-red-500'
                        : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                      : active
                        ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900'
                        : 'bg-ink-100 text-ink-500 dark:bg-ink-800 dark:text-ink-400'
                  }`}
                >
                  {groups[t.id].length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filter === 'missed' && list.length > 0 && (
        <p className="mb-4 text-sm text-ink-500 dark:text-ink-400">
          You can still write these. You get the full time from when you start, and the score is for your own
          practice: it isn’t counted in the class results.
        </p>
      )}

      {list.length === 0 ? (
        <EmptyState icon={empty.icon} title={empty.title} body={empty.body} />
      ) : (
        <div className="list-stack">
          {list.map((t) => (
            <ScheduledTestCard key={t.id} test={t} />
          ))}
        </div>
      )}
    </>
  );
}
