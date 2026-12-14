import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes';
import type { AttemptSummaryDto, ScheduledTestDto } from '../../types/attempt';
import { Icon } from '../ui/Icon';

const time = (iso: string | number) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export type TestState = 'live' | 'in-progress' | 'upcoming' | 'finished' | 'closed';

export function testState(t: ScheduledTestDto, now = Date.now()): TestState {
  if (t.attemptStatus === 'SUBMITTED' || t.attemptStatus === 'EXPIRED') return 'finished';
  if (t.attemptStatus === 'IN_PROGRESS') return 'in-progress';
  const start = Date.parse(t.scheduledAt);
  const end = Date.parse(t.endsAt);
  if (now < start) return 'upcoming';
  if (now < end) return 'live';
  return 'closed';
}

function Source({ institute, batchName }: Pick<ScheduledTestDto, 'institute' | 'batchName'>) {
  const parts = [institute ? `@${institute.slug}` : null, batchName].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="truncate text-xs font-medium text-ink-500 dark:text-ink-400">{parts.join(' · ')}</p>;
}

function DateTile({ iso, live }: { iso: string; live?: boolean }) {
  const d = new Date(iso);
  return (
    <div
      className={[
        'flex h-12 w-12 shrink-0 flex-col sm:h-14 sm:w-14 items-center justify-center rounded-lg border',
        live
          ? 'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-300'
          : 'border-ink-100 bg-ink-50 text-ink-700 dark:border-ink-800 dark:bg-ink-800/60 dark:text-ink-200',
      ].join(' ')}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
        {d.toLocaleDateString('en-IN', { month: 'short' })}
      </span>
      <span className="font-display text-xl font-bold leading-none">{d.getDate()}</span>
    </div>
  );
}

export function ScheduledTestCard({ test }: { test: ScheduledTestDto }) {
  const state = testState(test);
  const finished = state === 'finished' && test.attemptId;
  const to = finished ? ROUTES.STUDENT_RESULT(test.attemptId!) : ROUTES.STUDENT_TEST_INSTRUCTIONS(test.id);
  const wrong = test.marksWrong === 0 ? '0' : `−${Math.abs(test.marksWrong)}`;

  const status = {
    live: (
      <span className="badge badge-green">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-500 opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand-600" />
        </span>
        Live · ends {time(test.endsAt)}
      </span>
    ),
    'in-progress': <span className="badge badge-amber">In progress · ends {time(test.endsAt)}</span>,
    upcoming: <span className="badge badge-blue">{day(test.scheduledAt)} · {time(test.scheduledAt)}</span>,
    finished: (
      <span className="badge badge-gray">{test.attemptStatus === 'EXPIRED' ? 'Time ran out' : 'Submitted'}</span>
    ),
    closed: <span className="badge badge-gray">Missed</span>,
  }[state];

  const action = {
    live: { label: 'Start', cls: 'btn-primary' },
    'in-progress': { label: 'Continue', cls: 'btn-primary' },
    upcoming: { label: 'Details', cls: 'btn-secondary' },
    finished: { label: 'Result', cls: 'btn-secondary' },
    closed: { label: 'Details', cls: 'btn-secondary' },
  }[state];

  return (
    <Link
      to={to}
      className="card card-hover group flex items-center gap-3.5 p-4 sm:gap-4 sm:p-5"
    >
      <DateTile iso={test.scheduledAt} live={state === 'live' || state === 'in-progress'} />
      <div className="min-w-0 flex-1">
        <Source institute={test.institute} batchName={test.batchName} />
        <h3 className="mt-0.5 truncate font-display text-[15px] font-bold text-ink-900 sm:text-base dark:text-white">
          {test.name}
        </h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {status}
          <span className="text-xs text-ink-500 dark:text-ink-400">
            {test.questionCount} Qs · {test.durationMinutes} min · +{test.marksCorrect}/{wrong}
          </span>
        </div>
      </div>
      <span className={`btn btn-sm hidden shrink-0 sm:inline-flex ${action.cls}`}>{action.label}</span>
      <Icon name="chevronRight" size={18} className="shrink-0 text-ink-300 sm:hidden dark:text-ink-600" />
    </Link>
  );
}

export function AttemptCard({ attempt }: { attempt: AttemptSummaryDto }) {
  const done = attempt.status === 'SUBMITTED' || attempt.status === 'EXPIRED';
  const to = attempt.status === 'IN_PROGRESS' ? ROUTES.STUDENT_EXAM(attempt.id) : ROUTES.STUDENT_RESULT(attempt.id);
  const total = (attempt.correctCount ?? 0) + (attempt.wrongCount ?? 0) + (attempt.unattemptedCount ?? 0);
  const pctCorrect = total > 0 ? ((attempt.correctCount ?? 0) / total) * 100 : 0;
  const pctWrong = total > 0 ? ((attempt.wrongCount ?? 0) / total) * 100 : 0;
  const when = attempt.submittedAt ?? attempt.startedAt;

  return (
    <Link to={to} className="card card-hover flex items-center gap-4 p-4 sm:p-5">
      <div className="min-w-0 flex-1">
        {attempt.institute && (
          <p className="truncate text-xs font-medium text-ink-500 dark:text-ink-400">@{attempt.institute.slug}</p>
        )}
        <h3 className="mt-0.5 truncate font-display text-[15px] font-bold text-ink-900 sm:text-base dark:text-white">
          {attempt.testName}
        </h3>
        <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
          {day(when)} · {attempt.questionCount} questions
          {attempt.status === 'EXPIRED' && ' · time ran out'}
          {attempt.status === 'IN_PROGRESS' && ' · in progress'}
        </p>
        {done && total > 0 && (
          <div className="mt-3 flex items-center gap-3">
            <div className="flex h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
              <span className="bg-brand-600" style={{ width: `${pctCorrect}%` }} />
              <span className="bg-red-400" style={{ width: `${pctWrong}%` }} />
            </div>
            <span className="shrink-0 text-[11px] text-ink-500 tabular dark:text-ink-400">
              <span className="font-semibold text-brand-700 dark:text-brand-400">{attempt.correctCount}</span> right ·{' '}
              <span className="font-semibold text-red-600 dark:text-red-400">{attempt.wrongCount}</span> wrong ·{' '}
              {attempt.unattemptedCount} left
            </span>
          </div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className="page-title">
          {attempt.score ?? '—'}
        </p>
        <p className="mt-1 text-[11px] font-medium text-ink-500 dark:text-ink-400">score</p>
      </div>
    </Link>
  );
}
