import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { getTest, updateTest } from '../../lib/tests.api';
import { ROUTES } from '../../routes';
import { getApiErrorMessage } from '../../lib/api-error';
import type { TestStatus } from '../../types/test';
import { QuestionContent } from '../../components/QuestionContent';
import { OptionContent } from '../../components/OptionContent';

const STATUS_BADGE: Record<TestStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  SCHEDULED: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  COMPLETED: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
};

const STATUS_TRANSITIONS: Record<TestStatus, TestStatus | null> = {
  DRAFT: 'SCHEDULED',
  SCHEDULED: 'COMPLETED',
  COMPLETED: null,
};

const STATUS_ACTION_LABEL: Record<TestStatus, string> = {
  DRAFT: 'Mark as Scheduled',
  SCHEDULED: 'Mark as Completed',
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
      <div className="flex items-center justify-center py-20 text-slate-400 text-sm dark:text-slate-500">
        Loading test...
      </div>
    );
  }

  if (error || !test) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
        Test not found or failed to load.
      </div>
    );
  }

  const nextStatus = STATUS_TRANSITIONS[test.status];

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <Link
            to={ROUTES.TEACHER_TESTS}
            className="text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
          >
            ← My Tests
          </Link>
          <div className="mt-2 flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{test.name}</h1>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[test.status]}`}
            >
              {test.status}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => navigate(ROUTES.TEACHER_TEST_REVIEW(test.id))}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Edit Questions
          </button>
          {nextStatus && !test.locked && (
            <button
              onClick={() => updateMutation.mutate(nextStatus)}
              disabled={updateMutation.isPending}
              className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50 transition-colors dark:bg-brand-600 dark:hover:bg-brand-700"
            >
              {STATUS_ACTION_LABEL[test.status]}
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
          {actionError}
        </div>
      )}

      {test.locked && (
        <div className="mb-4 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:border-yellow-900 dark:bg-yellow-950/30 dark:text-yellow-300">
          Students have started this test. Its time, status, marking and question list are locked so nobody's
          attempt changes under them. Give a student more time from Analytics.
        </div>
      )}

      {/* Metadata */}
      <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ['Questions', String(test.questionCount)],
          ['Duration', `${test.durationMinutes} min`],
          ['Scheduled', formatDate(test.scheduledAt)],
          ['Created', formatDate(test.createdAt)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wide dark:text-slate-500">{label}</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{value}</p>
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
      <div className="rounded-2xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-800/60">
        <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-700">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Questions ({test.questions.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-50 dark:divide-slate-700">
          {test.questions.map((q, i) => (
            <div key={q.id} className="px-6 py-4">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-semibold text-slate-400 uppercase dark:text-slate-500">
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
                              ? 'bg-green-50 text-green-800 font-medium dark:bg-green-950/30 dark:text-green-300'
                              : 'bg-slate-50 text-slate-600 dark:bg-slate-900/60 dark:text-slate-300',
                          ].join(' ')}
                        >
                          {opt.isCorrect && (
                            <svg className="h-3.5 w-3.5 text-green-600 dark:text-green-400" viewBox="0 0 20 20" fill="currentColor">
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
    'w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white';

  return (
    <div className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-800/60">
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">Marking</h2>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-slate-600 dark:text-slate-300">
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
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
