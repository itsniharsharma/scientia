import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { getTest, updateTest } from '../../lib/tests.api';
import { ROUTES } from '../../routes';
import { getApiErrorMessage } from '../../lib/api-error';
import type { TestStatus } from '../../types/test';
import { QuestionContent } from '../../components/QuestionContent';
import { OptionContent } from '../../components/OptionContent';
import { Icon } from '../../components/ui/Icon';

const STATUS_BADGE: Record<TestStatus, string> = {
  DRAFT: 'badge-gray',
  SCHEDULED: 'badge-blue',
  COMPLETED: 'badge-green',
};

const STATUS_TRANSITIONS: Record<TestStatus, TestStatus | null> = {
  DRAFT: 'SCHEDULED',
  SCHEDULED: 'COMPLETED',
  COMPLETED: null,
};

const STATUS_ACTION_LABEL: Record<TestStatus, string> = {
  DRAFT: 'Mark scheduled',
  SCHEDULED: 'Mark completed',
  COMPLETED: '',
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function TestDetailPage() {
  const { testId } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: test, isLoading, error } = useQuery({
    queryKey: ['test', testId],
    queryFn: () => getTest(testId!),
    enabled: !!testId,
  });

  const [actionError, setActionError] = useState<string | null>(null);
  const updateMutation = useMutation({
    mutationFn: (status: TestStatus) => updateTest(testId!, { status }),
    onMutate: () => setActionError(null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test', testId] });
      queryClient.invalidateQueries({ queryKey: ['tests'] });
    },
    onError: (err) => setActionError(getApiErrorMessage(err, 'Could not change the status.')),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-ink-400 text-sm dark:text-ink-500">
        Loading test...
      </div>
    );
  }

  if (error || !test) {
    return (
      <div className="notice notice-error">
        Test not found or failed to load.
      </div>
    );
  }

  const nextStatus = STATUS_TRANSITIONS[test.status];

  return (
    <div>
      {/* Header: stacked on phones (title, then buttons side by side); one row from sm up. */}
      <div className="mb-6">
        <Link
          to={ROUTES.TEACHER_TESTS}
          className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white"
        >
          <Icon name="arrowLeft" size={15} /> Tests
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="page-title break-words">{test.name}</h1>
            <span className={`badge mt-2 ${STATUS_BADGE[test.status]}`}>
              {test.status.charAt(0) + test.status.slice(1).toLowerCase()}
            </span>
          </div>
          <div className={`grid gap-2 sm:flex sm:shrink-0 ${nextStatus && !test.locked ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button onClick={() => navigate(ROUTES.TEACHER_TEST_REVIEW(test.id))} className="btn btn-secondary">
              Edit questions
            </button>
            {nextStatus && !test.locked && (
              <button
                onClick={() => updateMutation.mutate(nextStatus)}
                disabled={updateMutation.isPending}
                className="btn btn-primary"
              >
                {STATUS_ACTION_LABEL[test.status]}
              </button>
            )}
          </div>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="notice notice-error mb-4">
          {actionError}
        </div>
      )}

      {test.locked && (
        <div className="mb-4 rounded-xl border border-saffron-200 bg-saffron-50 px-4 py-3 text-sm text-saffron-800 dark:border-saffron-900 dark:bg-saffron-950/30 dark:text-saffron-300">
          Students have started this test. Its time, status, marking and question list are locked so nobody's
          attempt changes under them. Give a student more time from Analytics.
        </div>
      )}

      {/* Metadata */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:mb-8 sm:grid-cols-4 sm:gap-4">
        {[
          ['Questions', String(test.questionCount)],
          ['Duration', `${test.durationMinutes} min`],
          ['Scheduled', formatDate(test.scheduledAt)],
          ['Created', formatDate(test.createdAt)],
        ].map(([label, value]) => (
          <div key={label} className="card p-4">
            <p className="text-xs text-ink-400 font-medium uppercase tracking-wide dark:text-ink-500">{label}</p>
            <p className="mt-1 text-[15px] font-bold text-ink-900 sm:text-base dark:text-white">{value}</p>
          </div>
        ))}
      </div>

      <MarkingSchemeCard
        key={`${test.marksCorrect}/${test.marksWrong}/${test.multiPartial}`}
        testId={test.id}
        locked={test.locked}
        marksCorrect={test.marksCorrect}
        marksWrong={test.marksWrong}
        multiPartial={test.multiPartial}
      />

      {/* Questions */}
      <div className="card">
        <div className="border-b border-ink-100 px-4 py-4 sm:px-6 dark:border-ink-700">
          <h2 className="section-title">
            Questions ({test.questions.length})
          </h2>
        </div>
        <div className="divide-y divide-ink-50 dark:divide-ink-700">
          {test.questions.map((q, i) => (
            <div key={q.id} className="px-4 py-4 sm:px-6">
              <div className="flex items-start gap-3 sm:gap-4">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink-100 text-xs font-bold text-ink-600 dark:bg-ink-700 dark:text-ink-300">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-semibold text-ink-400 uppercase dark:text-ink-500">
                      {q.questionType.replace('_', ' ')}
                    </span>
                  </div>
                  <QuestionContent
                    questionText={q.questionText}
                    questionImageUrl={q.questionImageUrl}
                    latexContent={q.latexContent}
                    questionNumber={i + 1}
                    className="text-sm"
                  />
                  {q.optionsJson.length > 0 && (
                    <div className="mt-2 flex flex-col gap-1">
                      {q.optionsJson.map((opt) => (
                        <div
                          key={opt.id}
                          className={[
                            'flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs',
                            opt.isCorrect
                              ? 'bg-brand-50 text-brand-800 font-medium dark:bg-brand-950/30 dark:text-brand-300'
                              : 'bg-ink-50 text-ink-600 dark:bg-ink-900/60 dark:text-ink-300',
                          ].join(' ')}
                        >
                          {opt.isCorrect && (
                            <svg className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          )}
                          <OptionContent
                            optionText={opt.optionText}
                            optionImageUrl={opt.optionImageUrl}
                            latexContent={opt.latexContent ?? null}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MarkingSchemeCard(props: {
  testId: string;
  locked: boolean;
  marksCorrect: number;
  marksWrong: number;
  multiPartial: boolean;
}) {
  const queryClient = useQueryClient();
  const [correct, setCorrect] = useState(String(props.marksCorrect));
  const [wrong, setWrong] = useState(String(Math.abs(props.marksWrong)));
  const [partial, setPartial] = useState(props.multiPartial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const c = Number(correct);
  const w = Number(wrong);
  const valid = Number.isInteger(c) && c >= 1 && c <= 100 && Number.isInteger(w) && w >= 0 && w <= 100;
  const changed = c !== props.marksCorrect || -w !== props.marksWrong || partial !== props.multiPartial;

  const save = useMutation({
    mutationFn: () => updateTest(props.testId, { marksCorrect: c, marksWrong: -w, multiPartial: partial }),
    onSuccess: () => {
      setMessage({ ok: true, text: 'Marking saved.' });
      queryClient.invalidateQueries({ queryKey: ['test', props.testId] });
      queryClient.invalidateQueries({ queryKey: ['tests'] });
    },
    onError: (err) => setMessage({ ok: false, text: getApiErrorMessage(err, 'Could not save marking.') }),
  });

  const input =
    'w-16 rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-sm text-ink-900 disabled:opacity-60 dark:border-ink-700 dark:bg-ink-900 dark:text-white';

  return (
    <div className="card mb-6 p-4 sm:mb-8 sm:p-5">
      <h2 className="section-title">Marking</h2>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink-600 dark:text-ink-300">
        <label className="flex items-center gap-2">
          Correct +
          <input className={input} inputMode="numeric" value={correct} disabled={props.locked}
            onChange={(e) => setCorrect(e.target.value.trim())} aria-label="Marks for a correct answer" />
        </label>
        <label className="flex items-center gap-2">
          Wrong −
          <input className={input} inputMode="numeric" value={wrong} disabled={props.locked}
            onChange={(e) => setWrong(e.target.value.trim())} aria-label="Marks taken for a wrong answer" />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={partial} disabled={props.locked} onChange={(e) => setPartial(e.target.checked)} />
          Partial marks on multi-correct (+1 per correct option, if no wrong option picked)
        </label>
        {!props.locked && (
          <button
            onClick={() => save.mutate()}
            disabled={!valid || !changed || save.isPending}
            className="rounded-lg bg-brand-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50 dark:bg-brand-600"
          >
            {save.isPending ? 'Saving...' : 'Save'}
          </button>
        )}
      </div>
      {!valid && <p className="mt-2 text-xs text-red-600 dark:text-red-400">Use whole numbers: correct 1–100, wrong 0–100.</p>}
      {message && (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-brand-700 dark:text-brand-400' : 'text-red-600 dark:text-red-400'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
