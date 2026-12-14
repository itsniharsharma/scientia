import { useQuery } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { getAttemptReview, apiErrorCode, apiErrorDetails } from '../../lib/attempts.api';
import { ROUTES } from '../../routes';
import { Icon } from '../../components/ui/Icon';
import type { ReviewQuestion, ReviewOption } from '../../types/attempt';
import { QuestionContent } from '../../components/QuestionContent';
import { OptionContent } from '../../components/OptionContent';

// ─── Status badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status, points }: { status: ReviewQuestion['status']; points: number }) {
  const pts = points > 0 ? `+${points}` : points < 0 ? `−${Math.abs(points)}` : '0';
  if (status === 'correct') {
    return (
      <span className="badge badge-green">
        Correct · {pts}
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="badge badge-amber">
        Partly correct · {pts}
      </span>
    );
  }
  if (status === 'wrong') {
    return (
      <span className="badge badge-red">
        Wrong · {pts}
      </span>
    );
  }
  return (
    <span className="badge badge-gray">
      Not answered
    </span>
  );
}

// ─── Option row ───────────────────────────────────────────────────────────────

function OptionRow({ opt, index }: { opt: ReviewOption; index: number }) {
  const letter = String.fromCharCode(65 + index); // A, B, C, D

  let classes =
    'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm transition-colors';
  let icon: string | null = null;

  if (opt.wasSelected && opt.isCorrect) {
    classes += ' border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-800 dark:bg-brand-950/30 dark:text-brand-300';
    icon = '✓';
  } else if (opt.wasSelected && !opt.isCorrect) {
    classes += ' border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300';
    icon = '✗';
  } else if (!opt.wasSelected && opt.isCorrect) {
    classes += ' border-brand-200 bg-brand-50/60 text-brand-800 dark:border-brand-900 dark:bg-brand-950/20 dark:text-brand-400';
    icon = '✓';
  } else {
    classes += ' border-ink-200 bg-white text-ink-600 dark:border-ink-700 dark:bg-ink-800 dark:text-ink-300';
  }

  return (
    <div className={classes}>
      <span className="shrink-0 font-semibold w-5">{letter}.</span>
      <OptionContent
        optionText={opt.optionText}
        optionImageUrl={opt.optionImageUrl}
        latexContent={opt.latexContent}
        className="flex-1"
      />
      {icon && (
        <span
          className={[
            'shrink-0 font-bold text-base',
            opt.isCorrect ? 'text-brand-600' : 'text-red-500',
          ].join(' ')}
        >
          {icon}
        </span>
      )}
    </div>
  );
}

// ─── Answer summary footer ────────────────────────────────────────────────────

function AnswerSummary({ question }: { question: ReviewQuestion }) {
  const { questionType, selectedAnswer, correctAnswer, options } = question;

  if (questionType === 'INTEGER') {
    const selectedVal =
      selectedAnswer?.type === 'integer' ? selectedAnswer.value : null;
    const correctVal =
      correctAnswer.type === 'integer' ? correctAnswer.value : null;

    return (
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-ink-50 pt-4">
        <FooterItem
          label="Your Answer"
          value={selectedVal !== null ? String(selectedVal) : 'Not Answered'}
          muted={selectedVal === null}
        />
        <FooterItem label="Correct Answer" value={correctVal !== null ? String(correctVal) : '—'} />
      </div>
    );
  }

  // SINGLE_CHOICE or MULTI_CHOICE
  const selectedIds =
    selectedAnswer?.type === 'choice' ? selectedAnswer.optionIds : [];
  const correctIds =
    correctAnswer.type === 'choice' ? correctAnswer.optionIds : [];

  const optionLabel = (id: string) => {
    const idx = options.findIndex((o) => o.id === id);
    const opt = options[idx];
    if (idx < 0) return id;
    const letter = String.fromCharCode(65 + idx);
    const label = opt?.optionText ?? (opt?.optionImageUrl ? '[Image]' : opt?.latexContent ? '[LaTeX]' : '');
    return `${letter}. ${label}`;
  };

  const yourAnswerText =
    selectedIds.length === 0
      ? 'Not Answered'
      : selectedIds.map(optionLabel).join(', ');

  const correctAnswerText = correctIds.map(optionLabel).join(', ');

  return (
    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-ink-50 pt-4">
      <FooterItem
        label="Your Answer"
        value={yourAnswerText}
        muted={selectedIds.length === 0}
      />
      <FooterItem label="Correct Answer" value={correctAnswerText} />
    </div>
  );
}

function FooterItem({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-400 mb-1 dark:text-ink-500">{label}</p>
      <p className={`text-sm font-semibold ${muted ? 'text-ink-400 italic dark:text-ink-500' : 'text-ink-800 dark:text-ink-100'}`}>
        {value}
      </p>
    </div>
  );
}

// ─── Question card ────────────────────────────────────────────────────────────

function QuestionCard({ question, number }: { question: ReviewQuestion; number: number }) {
  return (
    <div
      className={[
        'rounded-xl border bg-white p-4 shadow-card sm:p-6 dark:bg-ink-900',
        question.status === 'correct'
          ? 'border-brand-100 dark:border-brand-900'
          : question.status === 'wrong'
            ? 'border-red-100 dark:border-red-900'
            : question.status === 'partial'
              ? 'border-saffron-100 dark:border-saffron-900'
              : 'border-ink-100 dark:border-ink-800',
      ].join(' ')}
    >
      {/* Card header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white shrink-0 dark:bg-brand-600">
            {number}
          </span>
          <span className="text-xs text-ink-400 capitalize dark:text-ink-500">
            {question.questionType.toLowerCase().replace('_', ' ')}
          </span>
        </div>
        <StatusBadge status={question.status} points={question.points} />
      </div>

      <QuestionContent
        questionText={question.questionText}
        questionImageUrl={question.questionImageUrl}
        latexContent={question.latexContent}
        questionNumber={number}
        className="mb-4"
      />

      {/* Options (choice questions) */}
      {question.questionType !== 'INTEGER' && question.options.length > 0 && (
        <div className="space-y-2">
          {question.options.map((opt, i) => (
            <OptionRow key={opt.id} opt={opt} index={i} />
          ))}
        </div>
      )}

      {/* Integer input display */}
      {question.questionType === 'INTEGER' && (
        <div className="flex gap-4">
          <div className="rounded-xl border border-ink-200 bg-ink-50 px-5 py-3 dark:border-ink-700 dark:bg-ink-900/60">
            <p className="text-xs text-ink-400 mb-0.5 dark:text-ink-500">Your answer</p>
            <p className="text-lg font-bold text-ink-800 dark:text-ink-100">
              {question.selectedAnswer?.type === 'integer' && question.selectedAnswer.value !== null
                ? question.selectedAnswer.value
                : <span className="text-ink-400 font-normal italic dark:text-ink-500">Not answered</span>}
            </p>
          </div>
          <div
            className={[
              'rounded-xl border px-5 py-3',
              question.status === 'correct'
                ? 'border-brand-200 bg-brand-50 dark:border-brand-900 dark:bg-brand-950/30'
                : 'border-ink-200 bg-ink-50 dark:border-ink-700 dark:bg-ink-900/60',
            ].join(' ')}
          >
            <p className="text-xs text-ink-400 mb-0.5 dark:text-ink-500">Correct answer</p>
            <p className="text-lg font-bold text-brand-700 dark:text-brand-400">
              {question.correctAnswer.type === 'integer'
                ? question.correctAnswer.value
                : '—'}
            </p>
          </div>
        </div>
      )}

      {/* Answer summary footer (choice questions only) */}
      {question.questionType !== 'INTEGER' && <AnswerSummary question={question} />}
    </div>
  );
}

// ─── Summary stat card ────────────────────────────────────────────────────────

function SummaryStat({ label, value, dot }: { label: string; value: string | number; dot: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        {label}
      </dt>
      <dd className="tabular font-display text-2xl font-bold text-ink-900 dark:text-white">{value}</dd>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function AttemptReviewPage() {
  const { attemptId } = useParams<{ attemptId: string }>();

  const { data, isLoading, error } = useQuery({
    queryKey: ['attempt-review', attemptId],
    queryFn: () => getAttemptReview(attemptId!),
    enabled: !!attemptId,
    retry: (count, err) => apiErrorCode(err) !== 'REVIEW_LOCKED' && count < 2,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-ink-400 text-sm dark:text-ink-500">
        Loading review...
      </div>
    );
  }

  if (error) {
    if (apiErrorCode(error) === 'REVIEW_LOCKED') {
      const at = apiErrorDetails(error)?.availableAt;
      return (
        <div className="card mx-auto max-w-xl p-6 text-center">
          <p className="section-title">Answers are not open yet</p>
          <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">
            Other students are still writing this test.
            {typeof at === 'string' &&
              ` You can see the answers after ${new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`}
          </p>
          <Link
            to={ROUTES.STUDENT_RESULT(attemptId!)}
            className="btn btn-primary mt-4"
          >
            Back to result
          </Link>
        </div>
      );
    }
    const raw = (error as { response?: { data?: { error?: unknown } } })?.response?.data?.error;
    const msg = typeof raw === 'string' ? raw : 'Could not load review.';
    return (
      <div className="notice notice-error">
        {msg}
      </div>
    );
  }

  if (!data) return null;

  const { attempt, questions } = data;
  const total = questions.length;
  const maxScore = attempt.maxScore ?? total * 4;
  const score = attempt.score ?? 0;
  const percentage = maxScore > 0 ? Math.max(0, Math.round((score / maxScore) * 100)) : 0;

  const scoreColor =
    percentage >= 70 ? 'text-brand-700 dark:text-brand-400' : percentage >= 40 ? 'text-saffron-600' : 'text-red-600';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link to={ROUTES.STUDENT_RESULT(attemptId!)} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white">
        <Icon name="arrowLeft" size={16} /> Result
      </Link>

      <div className="card flex flex-col gap-5 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="min-w-0">
          <p className="eyebrow">Answers and solutions</p>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink-950 dark:text-white">{attempt.testName}</h1>
          {attempt.submittedAt && (
            <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
              Submitted{' '}
              {new Date(attempt.submittedAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
            </p>
          )}
        </div>
        <dl className="flex shrink-0 items-center gap-6 sm:gap-7">
          <div>
            <dt className="text-xs text-ink-500 dark:text-ink-400">Score</dt>
            <dd className={`tabular font-display text-2xl font-extrabold ${scoreColor}`}>
              {score}<span className="text-sm font-semibold text-ink-400"> / {maxScore}</span>
            </dd>
          </div>
          <SummaryStat label="Correct" value={attempt.correctCount ?? 0} dot="bg-brand-500" />
          <SummaryStat label="Wrong" value={attempt.wrongCount ?? 0} dot="bg-red-400" />
          <SummaryStat label="Skipped" value={attempt.unattemptedCount ?? 0} dot="bg-ink-300 dark:bg-ink-600" />
        </dl>
      </div>

      {/* Question list */}
      <div className="space-y-4">
        {questions.map((q, i) => (
          <QuestionCard key={q.id} question={q} number={i + 1} />
        ))}
      </div>

      {/* Bottom nav */}
      <div className="flex gap-3 pt-2 pb-8">
        <Link
          to={ROUTES.STUDENT_DASHBOARD}
          className="btn btn-secondary"
        >
          Back to home
        </Link>
        <Link
          to={ROUTES.STUDENT_TESTS}
          className="btn btn-ghost"
        >
          All tests
        </Link>
      </div>
    </div>
  );
}
