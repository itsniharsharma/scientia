import { useMemo, useState } from 'react';
import type { ScheduledTestDto } from '../../types/attempt';
import { ScheduledTestCard, testState } from '../../components/student/TestCards';
import { EmptyState } from '../../components/ui/EmptyState';

type Filter = 'now' | 'upcoming' | 'done';

/** Tests split into tabs: happening now, coming up, finished. */
export function TestsListBody({ tests }: { tests: ScheduledTestDto[] }) {
  const groups = useMemo(() => {
    const g: Record<Filter, ScheduledTestDto[]> = { now: [], upcoming: [], done: [] };
    for (const t of tests) {
      const s = testState(t);
      if (s === 'live' || s === 'in-progress') g.now.push(t);
      else if (s === 'upcoming') g.upcoming.push(t);
      else g.done.push(t);
    }
    g.upcoming.sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
    return g;
  }, [tests]);
  const [filter, setFilter] = useState<Filter>(() => (groups.now.length > 0 ? 'now' : 'upcoming'));

  const tabs: { id: Filter; label: string }[] = [
    { id: 'now', label: 'Live now' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'done', label: 'Finished' },
  ];
  const list = groups[filter];

  return (
    <>
      <div role="tablist" className="mb-5 flex gap-1 border-b border-ink-100 dark:border-ink-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => setFilter(t.id)}
            className={[
              '-mb-px flex items-center gap-2 border-b-2 px-3 pb-3 pt-1 text-sm font-semibold transition-colors',
              filter === t.id
                ? 'border-brand-700 text-ink-900 dark:border-brand-400 dark:text-white'
                : 'border-transparent text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200',
            ].join(' ')}
          >
            {t.label}
            <span
              className={`rounded-full px-1.5 py-px text-[11px] tabular ${
                filter === t.id ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-ink-100 text-ink-500 dark:bg-ink-800 dark:text-ink-400'
              }`}
            >
              {groups[t.id].length}
            </span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={filter === 'done' ? 'chart' : 'calendar'}
          title={filter === 'now' ? 'Nothing live right now' : filter === 'upcoming' ? 'No tests scheduled' : 'No finished tests yet'}
          body={
            filter === 'done'
              ? 'Tests you finish will show up here with your score.'
              : 'When your teacher schedules a test for your batch, it appears here.'
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((t) => (
            <ScheduledTestCard key={t.id} test={t} />
          ))}
        </div>
      )}
    </>
  );
}
