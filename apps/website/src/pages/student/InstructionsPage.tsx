import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { listScheduledTests, startAttempt, apiErrorCode, apiErrorDetails } from '../../lib/attempts.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { ROUTES } from '../../routes';
import { InstitutePrefix } from '../../components/InstitutePrefix';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';

export function InstructionsPage() {
  const { testId } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const now = useNow(1_000);

  const { data: tests, isLoading, refetch } = useQuery({
    queryKey: ['student-tests'],
    queryFn: listScheduledTests,
    // Always fresh: a stale list could offer "Start" for a test already started.
    refetchOnMount: 'always',
  });

  const test = tests?.find((t) => t.id === testId);

  // Starting is safe to repeat: the server returns the attempt already open
  // (double tap, lost reply, second device), so there is no dead end.
  const startMutation = useMutation({
    mutationFn: () => startAttempt(testId!),
    onSuccess: (attempt) => navigate(ROUTES.STUDENT_EXAM(attempt.id)),
    onError: (err: unknown) => {
      const attemptId = apiErrorDetails(err)?.attemptId;
      if (apiErrorCode(err) === 'ATTEMPT_CLOSED' && typeof attemptId === 'string') {
        navigate(ROUTES.STUDENT_RESULT(attemptId));
        return;
      }
      setError(getApiErrorMessage(err, 'Failed to start test. Please try again.'));
      void refetch();
    },
  });

  if (isLoading) return <LoadingState label="Loading test" />;

  if (!test) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon="clipboard"
          title="This test isn’t available"
          body="It may have ended, or it isn’t scheduled for your batch."
          action={<Link to={ROUTES.STUDENT_RECENT_TESTS} className="btn btn-secondary">See your results</Link>}
        />
      </div>
    );
  }

  if ((test.attemptStatus === 'SUBMITTED' || test.attemptStatus === 'EXPIRED') && test.attemptId) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon="checkCircle"
          title="You’ve finished this test"
          body="Your score and answers are on the result page."
          action={
            <button onClick={() => navigate(ROUTES.STUDENT_RESULT(test.attemptId!))} className="btn btn-primary">
              View result
            </button>
          }
        />
      </div>
    );
  }

  const isResume = test.attemptStatus === 'IN_PROGRESS';
  const startsAt = Date.parse(test.scheduledAt);
  const endsAt = Date.parse(test.endsAt);
  // Over for the class: writing it now is a late attempt with the full time.
  const missed = !!test.missed;
  const notYet = !isResume && now < startsAt;
  const minutesLeft = Math.max(0, Math.floor((endsAt - now) / 60_000));
  const late = !missed && !notYet && minutesLeft < test.durationMinutes;
  const timeOfDay = (ms: number) =>
    new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const dateLabel = new Date(startsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const wrongMark = test.marksWrong === 0 ? '0' : `−${Math.abs(test.marksWrong)}`;

  const timing = !missed
    ? `The test closes at ${timeOfDay(endsAt)} for everyone, whenever you start. The timer can’t be paused.`
    : isResume
      ? `Your time runs out at ${timeOfDay(endsAt)}. The timer can’t be paused.`
      : `You get the full ${test.durationMinutes} minutes from the moment you start. The timer can’t be paused.`;
  const rules = [
    timing,
    'Answers save automatically as you go.',
    'If your connection drops, answers stay on this device and are sent when you’re back online. Refreshing or reopening the test picks up where you left off.',
    'The test submits itself when the timer reaches zero.',
    'You can mark questions for review and come back to them before submitting.',
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <Link to={ROUTES.STUDENT_UPCOMING_TESTS} className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white">
        <Icon name="arrowLeft" size={16} /> Tests
      </Link>

      <div className="card overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-5 sm:px-8 sm:py-6 dark:border-ink-800">
          <p className="eyebrow">Instructions</p>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px] dark:text-white">
            <InstitutePrefix institute={test.institute} />{test.name}
          </h1>
          <dl className="mt-5 grid grid-cols-3 divide-x divide-ink-100 rounded-xl border border-ink-100 dark:divide-ink-800 dark:border-ink-800">
            <Fact label="Questions" value={String(test.questionCount)} />
            <Fact label="Duration" value={`${test.durationMinutes} min`} />
            <Fact label="Date" value={dateLabel} />
          </dl>
        </div>

        <div className="grid gap-7 px-5 py-5 sm:gap-8 sm:px-8 sm:py-8 md:grid-cols-[200px_1fr]">
          <section>
            <h2 className="eyebrow">Marking</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <Mark label="Correct" value={`+${test.marksCorrect}`} tone="text-brand-700 dark:text-brand-400" />
              <Mark label="Wrong" value={wrongMark} tone="text-red-600 dark:text-red-400" />
              <Mark label="Not answered" value="0" tone="text-ink-500 dark:text-ink-400" />
            </dl>
            {test.multiPartial && (
              <p className="mt-3 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
                Multi-correct: each correct option picked earns +1, if no wrong option is picked.
              </p>
            )}
          </section>

          <section>
            <h2 className="eyebrow">Before you begin</h2>
            <ol className="mt-3 space-y-3 text-sm leading-relaxed text-ink-700 dark:text-ink-300">
              {rules.map((r, i) => (
                <li key={i} className="flex gap-3">
                  <span className="tabular mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink-100 text-[11px] font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
                    {i + 1}
                  </span>
                  {r}
                </li>
              ))}
            </ol>
            <div className="mt-5 flex gap-3 rounded-xl border border-red-200 bg-red-50/60 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
              <Icon name="shield" size={18} className="mt-0.5 shrink-0" />
              <p>
                Stay on the exam screen until you submit. Leaving it for more than a few seconds (switching tabs or
                apps, closing the page) or taking a screenshot is recorded and shown to your teacher.
              </p>
            </div>
          </section>
        </div>

        <div className="border-t border-ink-100 bg-ink-50/60 px-6 py-5 sm:px-8 dark:border-ink-800 dark:bg-ink-900/40">
          {missed && !isResume && (
            <div className="notice notice-info mb-4 flex gap-3">
              <Icon name="clock" size={18} className="mt-0.5 shrink-0" />
              <p>
                You missed this test: it ended on {dateLabel} at {timeOfDay(endsAt)}.
                You can still write it now for practice. You’ll see your score and the solutions as soon as you
                submit, but it <strong>won’t be counted in the class results</strong>.
              </p>
            </div>
          )}
          {late && !isResume && (
            <div className="notice notice-warn mb-4">
              This test opened at {timeOfDay(startsAt)} and closes at {timeOfDay(endsAt)}. If you start now you’ll have
              about <strong>{minutesLeft} min</strong>, not the full {test.durationMinutes}.
            </div>
          )}
          {error && (
            <div role="alert" className="notice notice-error mb-4">
              {error}
            </div>
          )}
          <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-center text-xs text-ink-500 sm:text-left dark:text-ink-400">
              {notYet
                ? `Opens at ${timeOfDay(startsAt)}`
                : missed && !isResume
                  ? `${test.durationMinutes} min from when you start`
                  : `Closes at ${timeOfDay(endsAt)}`}
            </p>
            <button
              onClick={() => {
                setError(null);
                startMutation.mutate();
              }}
              disabled={startMutation.isPending || notYet}
              className="btn btn-primary btn-lg sm:min-w-[220px]"
            >
              {startMutation.isPending
                ? 'Starting…'
                : notYet
                  ? `Starts in ${countdown(startsAt - now)}`
                  : isResume
                    ? 'Resume exam'
                    : missed
                      ? 'Attempt now'
                      : 'Start exam'}
              {!startMutation.isPending && !notYet && <Icon name="arrowRight" size={18} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 sm:px-4">
      <dt className="text-xs text-ink-500 dark:text-ink-400">{label}</dt>
      <dd className="tabular mt-0.5 truncate font-display text-base font-bold text-ink-900 sm:text-lg dark:text-white">{value}</dd>
    </div>
  );
}

function Mark({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="flex items-baseline justify-between border-b border-dashed border-ink-200 pb-2 last:border-0 dark:border-ink-800">
      <dt className="text-ink-600 dark:text-ink-400">{label}</dt>
      <dd className={`tabular font-display text-lg font-bold ${tone}`}>{value}</dd>
    </div>
  );
}

// Re-renders every `ms` so countdowns stay current.
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
