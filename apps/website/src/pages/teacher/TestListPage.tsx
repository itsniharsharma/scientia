import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import { listTests, deleteTest } from '../../lib/tests.api';
import { ROUTES } from '../../routes';
import type { TestDto, TestStatus } from '../../types/test';
import { PageHeader } from '../../components/ui/PageHeader';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';

const STATUS: Record<TestStatus, { label: string; cls: string }> = {
  DRAFT: { label: 'Draft', cls: 'badge badge-gray' },
  SCHEDULED: { label: 'Scheduled', cls: 'badge badge-blue' },
  COMPLETED: { label: 'Completed', cls: 'badge badge-green' },
};

type Filter = 'ALL' | TestStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'DRAFT', label: 'Drafts' },
];

export function TestRow({ test, onDelete, hideBatch = false }: { test: TestDto; onDelete: (id: string) => void; hideBatch?: boolean }) {
  const navigate = useNavigate();
  const d = new Date(test.scheduledAt);
  const status = STATUS[test.status];

  return (
    <li className="group relative flex items-center gap-4 px-4 py-4 transition-colors hover:bg-ink-50/70 sm:px-5 dark:hover:bg-ink-800/40">
      <div className="hidden h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-ink-100 bg-ink-50 sm:flex dark:border-ink-700 dark:bg-ink-800/60">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400">
          {d.toLocaleDateString('en-IN', { month: 'short' })}
        </span>
        <span className="tabular font-display text-lg font-bold leading-none text-ink-900 dark:text-white">{d.getDate()}</span>
      </div>

      <div className="min-w-0 flex-1">
        <Link
          to={ROUTES.TEACHER_TEST(test.id)}
          className="block truncate font-display text-[15px] font-bold text-ink-900 after:absolute after:inset-0 dark:text-white"
        >
          {test.name}
        </Link>
        {/* Phones: status and time, then batch and size. */}
        <div className="mt-1.5 flex items-center gap-2 text-[13px] text-ink-500 sm:hidden dark:text-ink-400">
          <span className={status.cls}>{status.label}</span>
          <span className="tabular truncate">
            {d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </span>
        </div>
        <p className="mt-1 truncate text-[13px] text-ink-500 sm:hidden dark:text-ink-400">
          {[!hideBatch && test.batchName, `${test.questionCount} Qs · ${test.durationMinutes} min`].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-1 hidden flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-500 sm:flex dark:text-ink-400">
          <span className={status.cls}>{status.label}</span>
          {!hideBatch && test.batchName && <span className="truncate">{test.batchName}</span>}
          <span aria-hidden="true">·</span>
          <span className="tabular">
            {d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular">
            {test.questionCount} Qs · {test.durationMinutes} min
          </span>
        </p>
      </div>

      <div className="relative z-10 flex shrink-0 items-center gap-1.5">
        {test.status === 'COMPLETED' && (
          <button onClick={() => navigate(ROUTES.TEACHER_TEST_ANALYTICS(test.id))} className="btn btn-secondary btn-sm">
            <Icon name="chart" size={15} />
            <span className="hidden md:inline">Analytics</span>
          </button>
        )}
        <button onClick={() => navigate(ROUTES.TEACHER_TEST_REVIEW(test.id))} className="btn btn-ghost btn-sm hidden sm:inline-flex">
          Review
        </button>
        {test.status === 'DRAFT' && (
          <button
            onClick={() => onDelete(test.id)}
            className="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
            aria-label={`Delete ${test.name}`}
          >
            <Icon name="trash" size={15} />
          </button>
        )}
        <Icon name="chevronRight" size={18} className="text-ink-300 dark:text-ink-600" />
      </div>
    </li>
  );
}

export function TestListPage() {
  const queryClient = useQueryClient();
  const { data: tests, isLoading, error } = useQuery({ queryKey: ['tests'], queryFn: listTests });
  const [filter, setFilter] = useState<Filter>('ALL');

  const deleteMutation = useMutation({
    mutationFn: deleteTest,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tests'] }),
  });

  const handleDelete = (id: string) => {
    if (window.confirm('Delete this draft test? This cannot be undone.')) {
      deleteMutation.mutate(id);
    }
  };

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { ALL: 0, DRAFT: 0, SCHEDULED: 0, COMPLETED: 0 };
    for (const t of tests ?? []) {
      c.ALL++;
      c[t.status]++;
    }
    return c;
  }, [tests]);

  const shown = (tests ?? []).filter((t) => filter === 'ALL' || t.status === filter);

  return (
    <div>
      <PageHeader
        title="Tests"
        subtitle="Every test across your batches."
        actions={
          <Link to={ROUTES.TEACHER_TEST_NEW} className="btn btn-primary">
            <Icon name="plus" size={16} /> New test
          </Link>
        }
      />

      {isLoading && <LoadingState label="Loading tests" />}

      {error && <div className="notice notice-error">Couldn’t load tests. Please refresh.</div>}

      {tests && tests.length === 0 && (
        <EmptyState
          icon="clipboard"
          title="No tests yet"
          body="Create your first test. You can pick questions, set marking and schedule it for a batch."
          action={
            <Link to={ROUTES.TEACHER_TEST_NEW} className="btn btn-primary">
              <Icon name="plus" size={16} /> New test
            </Link>
          }
        />
      )}

      {tests && tests.length > 0 && (
        <>
          <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-ink-100 dark:border-ink-800">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={[
                  '-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-semibold transition-colors sm:gap-2 sm:px-3',
                  filter === f.key
                    ? 'border-brand-700 text-ink-900 dark:border-brand-400 dark:text-white'
                    : 'border-transparent text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200',
                ].join(' ')}
              >
                {f.label}
                <span className="tabular rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
                  {counts[f.key]}
                </span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <EmptyState compact icon="clipboard" title="Nothing here" body="No tests match this filter." />
          ) : (
            <ul className="card divide-y divide-ink-100 overflow-hidden dark:divide-ink-800">
              {shown.map((t) => (
                <TestRow key={t.id} test={t} onDelete={handleDelete} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
