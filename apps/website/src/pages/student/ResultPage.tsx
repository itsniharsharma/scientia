import type React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { getAttempt } from '../../lib/attempts.api';
import { ROUTES } from '../../routes';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';

export function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();

  const { data: attempt, isLoading, error } = useQuery({
    queryKey: ['attempt', attemptId],
    queryFn: () => getAttempt(attemptId!),
    enabled: !!attemptId,
    // Right after time-up the server may still be closing the attempt:
    // keep asking until the result is in.
    refetchInterval: (q) =>
      q.state.data?.status === 'IN_PROGRESS' && Date.parse(q.state.data.deadline) <= Date.now() ? 5_000 : false,
  });

  if (isLoading) return <LoadingState label="Loading result" />;

  if (error || !attempt) {
    return <div className="notice notice-error">Couldn’t load this result. Please try again.</div>;
  }

  if (attempt.status === 'IN_PROGRESS' && Date.parse(attempt.deadline) <= Date.now()) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon="clock"
          title="Time’s up. Finalising your result…"
          body="Your saved answers are being marked. This page updates by itself."
        />
      </div>
    );
  }

  if (attempt.status === 'IN_PROGRESS') {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon="play"
          title="This attempt isn’t submitted yet"
          action={
            <Link to={ROUTES.STUDENT_EXAM(attemptId!)} className="btn btn-primary">
              Continue exam
            </Link>
          }
        />
      </div>
    );
  }

  const total = attempt.test.questionCount;
  const correct = attempt.correctCount ?? 0;
  const wrong = attempt.wrongCount ?? 0;
  const unattempted = attempt.unattemptedCount ?? 0;
  const score = attempt.score ?? 0;
  const maxScore = attempt.test.maxScore ?? total * 4;
  const correctPoints = correct * (attempt.test.marksCorrect ?? 4);
  const otherPoints = score - correctPoints; // wrong answers, plus partial credit if any
  const reviewAt = attempt.reviewAvailableAt ? Date.parse(attempt.reviewAvailableAt) : 0;
  const reviewOpen = Date.now() >= reviewAt;
  const percentage = maxScore > 0 ? Math.max(0, Math.round((score / maxScore) * 100)) : 0;
  const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : null;
  const submittedAt = new Date(attempt.submittedAt!);
  const minutesTaken = Math.max(1, Math.round((submittedAt.getTime() - Date.parse(attempt.startedAt)) / 60_000));
  const pct = (n: number) => (total > 0 ? `${(n / total) * 100}%` : '0%');

  const tone =
    percentage >= 70
      ? { text: 'text-brand-700 dark:text-brand-400', stroke: 'stroke-brand-600 dark:stroke-brand-400' }
      : percentage >= 40
        ? { text: 'text-saffron-700 dark:text-saffron-400', stroke: 'stroke-saffron-500' }
        : { text: 'text-red-600 dark:text-red-400', stroke: 'stroke-red-500' };

  return (
    <div className="mx-auto max-w-3xl">
      <Link to={ROUTES.STUDENT_RECENT_TESTS} className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white">
        <Icon name="arrowLeft" size={16} /> Results
      </Link>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-6 px-5 py-6 sm:flex-row sm:items-center sm:gap-8 sm:px-8">
          <ScoreRing percentage={percentage} strokeClass={tone.stroke}>
            <span className={`tabular font-display text-4xl font-extrabold tracking-tight ${tone.text}`}>{score}</span>
            <span className="tabular text-xs text-ink-500 dark:text-ink-400">of {maxScore}</span>
          </ScoreRing>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium text-brand-700 dark:text-brand-400">
              <Icon name="checkCircle" size={16} />
              {attempt.status === 'EXPIRED' ? 'Submitted automatically when time ran out' : 'Submitted'}
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px] dark:text-white">
              {attempt.test.name}
            </h1>
            <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-400">
              {submittedAt.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
              {' · '}
              {percentage}% of marks
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 border-t border-ink-100 sm:grid-cols-4 dark:border-ink-800">
          <Stat label="Correct" value={correct} sub={`+${correctPoints} marks`} dot="bg-brand-500" />
          <Stat label="Wrong" value={wrong} sub={`${otherPoints > 0 ? '+' : otherPoints < 0 ? '−' : ''}${Math.abs(otherPoints)} marks`} dot="bg-red-400" />
          <Stat label="Not answered" value={unattempted} sub="0 marks" dot="bg-ink-300 dark:bg-ink-600" />
          <Stat label="Accuracy" value={accuracy === null ? '—' : `${accuracy}%`} sub={`${minutesTaken} of ${attempt.test.durationMinutes} min used`} />
        </dl>

        <div className="border-t border-ink-100 px-5 py-5 sm:px-8 dark:border-ink-800">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800" aria-hidden="true">
            <div className="bg-brand-500" style={{ width: pct(correct) }} />
            <div className="bg-red-400" style={{ width: pct(wrong) }} />
          </div>
          <p className="mt-2 text-xs text-ink-500 dark:text-ink-400">
            {correct} correct, {wrong} wrong and {unattempted} not answered, out of {total} questions
          </p>
        </div>
      </div>

      <div className="mt-4 card flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <p className="font-display text-[15px] font-bold text-ink-900 dark:text-white">Answers and solutions</p>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
            {reviewOpen
              ? 'Go through every question with the correct answer and explanation.'
              : `Answers open at ${new Date(reviewAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}, after everyone has finished.`}
          </p>
        </div>
        {reviewOpen ? (
          <Link to={ROUTES.STUDENT_REVIEW(attemptId!)} className="btn btn-primary shrink-0">
            See answers and solutions <Icon name="arrowRight" size={16} />
          </Link>
        ) : (
          <span className="badge badge-gray shrink-0">
            <Icon name="clock" size={14} /> Locked
          </span>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link to={ROUTES.STUDENT_DASHBOARD} className="btn btn-secondary">Back to home</Link>
        <Link to={ROUTES.STUDENT_TESTS} className="btn btn-ghost">All tests</Link>
      </div>
    </div>
  );
}

function ScoreRing({ percentage, strokeClass, children }: { percentage: number; strokeClass: string; children: React.ReactNode }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-32 w-32 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="9" className="stroke-ink-100 dark:stroke-ink-800" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, percentage) / 100)}
          className={strokeClass}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

function Stat({ label, value, sub, dot }: { label: string; value: number | string; sub: string; dot?: string }) {
  return (
    <div className="border-ink-100 px-5 py-4 odd:border-r sm:border-r sm:px-8 sm:last:border-r-0 dark:border-ink-800 [&:nth-child(-n+2)]:border-b sm:[&:nth-child(-n+2)]:border-b-0">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-ink-500 dark:text-ink-400">
        {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
        {label}
      </dt>
      <dd className="tabular mt-1 font-display text-2xl font-bold text-ink-900 dark:text-white">{value}</dd>
      <dd className="tabular text-xs text-ink-500 dark:text-ink-400">{sub}</dd>
    </div>
  );
}
