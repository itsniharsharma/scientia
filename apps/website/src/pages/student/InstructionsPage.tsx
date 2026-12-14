import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { listScheduledTests, startAttempt, apiErrorCode, apiErrorDetails } from '../../lib/attempts.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { ROUTES } from '../../routes';
import { InstitutePrefix } from '../../components/InstitutePrefix';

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

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 text-sm dark:text-slate-500">
        Loading...
      </div>
    );
  }

  if (!test) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
        This test is not available — it may have ended, or it isn't scheduled for you.{' '}
        <Link to={ROUTES.STUDENT_RECENT_TESTS} className="underline">
          See your results
        </Link>
      </div>
    );
  }

  if ((test.attemptStatus === 'SUBMITTED' || test.attemptStatus === 'EXPIRED') && test.attemptId) {
    return (
      <div className="mx-auto max-w-xl text-center py-20">
        <p className="text-lg font-semibold text-slate-800 dark:text-slate-100">You have already finished this test.</p>
        <button
          onClick={() => navigate(ROUTES.STUDENT_RESULT(test.attemptId!))}
          className="mt-4 rounded-xl bg-brand-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-700"
        >
          View Result
        </button>
      </div>
    );
  }

  const isResume = test.attemptStatus === 'IN_PROGRESS';
  const startsAt = Date.parse(test.scheduledAt);
  const endsAt = Date.parse(test.endsAt);
  const notYet = !isResume && now < startsAt;
  const minutesLeft = Math.max(0, Math.floor((endsAt - now) / 60_000));
  const late = !notYet && minutesLeft < test.durationMinutes;
  const timeOfDay = (ms: number) =>
    new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const wrongMark = test.marksWrong === 0 ? '0' : `−${Math.abs(test.marksWrong)}`;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="rounded-2xl border border-slate-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-800/60">
        {/* Header */}
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
            Examination Instructions
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"><InstitutePrefix institute={test.institute} />{test.name}</h1>
        </div>

        {/* Test Info */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <InfoCard
            icon="📝"
            label="Questions"
            value={String(test.questionCount)}
          />
          <InfoCard
            icon="⏱"
            label="Duration"
            value={`${test.durationMinutes} min`}
          />
          <InfoCard
            icon="📅"
            label="Scheduled"
            value={new Date(test.scheduledAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })}
          />
        </div>

        {/* Marking Scheme */}
        <div className="mb-8">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Marking Scheme
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <MarkCard color="green" label="Correct Answer" value={`+${test.marksCorrect}`} />
            <MarkCard color="red" label="Wrong Answer" value={wrongMark} />
            <MarkCard color="slate" label="Unattempted" value="0" />
          </div>
          {test.multiPartial && (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Multi-correct questions: picking some of the correct options (and no wrong one) earns +1 for each.
            </p>
          )}
        </div>

        {/* Rules */}
        <div className="mb-8 rounded-xl bg-slate-50 p-5 dark:bg-slate-900/60">
          <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Important Rules</h2>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex gap-2">
              <span className="text-slate-400 shrink-0 dark:text-slate-500">•</span>
              The test ends at {timeOfDay(endsAt)} for everyone, whenever you start. The timer cannot be paused.
            </li>
            <li className="flex gap-2">
              <span className="text-slate-400 shrink-0 dark:text-slate-500">•</span>
              Your answers are saved automatically as you go.
            </li>
            <li className="flex gap-2">
              <span className="text-slate-400 shrink-0 dark:text-slate-500">•</span>
              If you lose connection, your answers are kept on this device and sent when you're back online.
              If you refresh or reopen the test, you continue where you left off.
            </li>
            <li className="flex gap-2">
              <span className="text-slate-400 shrink-0 dark:text-slate-500">•</span>
              The test auto-submits when the timer reaches zero.
            </li>
            <li className="flex gap-2">
              <span className="text-slate-400 shrink-0 dark:text-slate-500">•</span>
              You can mark questions for review and return to them before submitting.
            </li>
            <li className="flex gap-2 font-medium text-red-700 dark:text-red-400">
              <span className="shrink-0">⚑</span>
              Stay on the exam screen until you submit. Leaving it for more than a few seconds
              (switching tabs or apps, closing the page) or taking a screenshot is recorded and
              shown to your teacher.
            </li>
          </ul>
        </div>

        {late && !isResume && (
          <div className="mb-4 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:border-yellow-900 dark:bg-yellow-950/30 dark:text-yellow-300">
            This test started at {timeOfDay(startsAt)} and ends at {timeOfDay(endsAt)}. If you start now you will have
            about <strong>{minutesLeft} min</strong>, not the full {test.durationMinutes}.
          </div>
        )}

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
            {error}
          </div>
        )}

        <button
          onClick={() => {
            setError(null);
            startMutation.mutate();
          }}
          disabled={startMutation.isPending || notYet}
          className="w-full rounded-xl bg-brand-700 py-3 text-sm font-semibold text-white hover:bg-brand-800 transition-colors disabled:opacity-60 dark:bg-brand-600 dark:hover:bg-brand-700"
        >
          {startMutation.isPending
            ? 'Starting...'
            : notYet
              ? `Starts in ${countdown(startsAt - now)}`
              : isResume
                ? 'Resume Exam'
                : 'Start Exam'}
        </button>
      </div>
    </div>
  );
}

function InfoCard({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-center dark:border-slate-700 dark:bg-slate-900/60">
      <div className="text-2xl mb-1">{icon}</div>
      <p className="text-lg font-bold text-slate-900 dark:text-white">{value}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
}

function MarkCard({
  color,
  label,
  value,
}: {
  color: 'green' | 'red' | 'slate';
  label: string;
  value: string;
}) {
  const colorMap = {
    green: 'bg-green-50 text-green-700 border-green-100 dark:bg-green-950/30 dark:text-green-400 dark:border-green-900',
    red: 'bg-red-50 text-red-600 border-red-100 dark:bg-red-950/30 dark:text-red-400 dark:border-red-900',
    slate: 'bg-slate-50 text-slate-500 border-slate-100 dark:bg-slate-900/60 dark:text-slate-400 dark:border-slate-700',
  };
  return (
    <div className={`rounded-xl border p-4 text-center ${colorMap[color]}`}>
      <p className="text-2xl font-bold">{value}</p>
      <p className="mt-1 text-xs">{label}</p>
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
