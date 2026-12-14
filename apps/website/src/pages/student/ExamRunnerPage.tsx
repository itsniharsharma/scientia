import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getAttempt, saveResponses, submitAttempt } from '../../lib/attempts.api';
import { createRequestQueue } from '../../lib/requestQueue';
import { useExamIntegrity } from '../../lib/useExamIntegrity';
import { ROUTES } from '../../routes';
import type { AttemptWithDetailsDto, SelectedAnswer } from '../../types/attempt';
import type { TestQuestionDto, TestOptionSnapshot } from '../../types/test';
import { QuestionContent } from '../../components/QuestionContent';
import { OptionContent } from '../../components/OptionContent';
import { QuestionPalette, QuestionPaletteDrawer } from '../../components/exam/QuestionPalette';
import { isAnswered, paletteStatus, summarisePalette } from '../../lib/questionPalette';

// ─── Local-storage crash recovery ────────────────────────────────────────────

const lsKey = (id: string) => `exam_state_${id}`;

interface LocalState {
  currentIndex: number;
  markedIds: string[];
}

function loadLocalState(attemptId: string): LocalState {
  try {
    const raw = localStorage.getItem(lsKey(attemptId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalState>;
      return {
        currentIndex: Number.isInteger(parsed.currentIndex) ? parsed.currentIndex! : 0,
        markedIds: Array.isArray(parsed.markedIds) ? parsed.markedIds : [],
      };
    }
  } catch {}
  return { currentIndex: 0, markedIds: [] };
}

function saveLocalState(attemptId: string, state: LocalState) {
  localStorage.setItem(lsKey(attemptId), JSON.stringify(state));
}

function clearLocalState(attemptId: string) {
  localStorage.removeItem(lsKey(attemptId));
}

// ─── Timer helpers ────────────────────────────────────────────────────────────

function calcRemaining(startedAt: string, durationMinutes: number): number {
  const endMs = new Date(startedAt).getTime() + durationMinutes * 60 * 1000;
  return Math.max(0, Math.floor((endMs - Date.now()) / 1000));
}

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─── Question renderer ────────────────────────────────────────────────────────

function QuestionPanel({
  question,
  answer,
  onChange,
}: {
  question: TestQuestionDto;
  answer: SelectedAnswer | null;
  onChange: (ans: SelectedAnswer | null) => void;
}) {
  if (question.questionType === 'INTEGER') {
    const intVal =
      answer?.type === 'integer' ? (answer.value !== null ? String(answer.value) : '') : '';

    return (
      <div className="space-y-4">
        <QuestionContent
          questionText={question.questionText}
          questionImageUrl={question.questionImageUrl}
          latexContent={question.latexContent}
        />
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-2 dark:text-slate-300">
            Enter your answer (integer):
          </label>
          <input
            type="number"
            value={intVal}
            onChange={(e) => {
              const val = e.target.value.trim();
              if (val === '') {
                onChange(null);
              } else {
                const parsed = parseInt(val, 10);
                if (!isNaN(parsed)) onChange({ type: 'integer', value: parsed });
              }
            }}
            className="w-40 rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-brand-700 focus:ring-offset-1 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:ring-brand-500 dark:focus:ring-offset-slate-800"
            placeholder="e.g. 42"
          />
        </div>
      </div>
    );
  }

  // SINGLE_CHOICE or MULTI_CHOICE
  const selectedIds: string[] =
    answer?.type === 'choice' ? answer.optionIds : [];

  const toggleOption = (optId: string) => {
    if (question.questionType === 'SINGLE_CHOICE') {
      if (selectedIds[0] === optId) {
        onChange(null); // deselect
      } else {
        onChange({ type: 'choice', optionIds: [optId] });
      }
    } else {
      // MULTI_CHOICE
      const next = selectedIds.includes(optId)
        ? selectedIds.filter((id) => id !== optId)
        : [...selectedIds, optId];
      onChange(next.length > 0 ? { type: 'choice', optionIds: next } : null);
    }
  };

  return (
    <div className="space-y-4">
      <QuestionContent
        questionText={question.questionText}
        questionImageUrl={question.questionImageUrl}
        latexContent={question.latexContent}
      />
      {question.questionType === 'MULTI_CHOICE' && (
        <p className="text-xs text-slate-400 dark:text-slate-500">Select all that apply</p>
      )}
      <div className="space-y-2.5">
        {(question.optionsJson as TestOptionSnapshot[])
          .sort((a, b) => a.position - b.position)
          .map((opt) => {
            const selected = selectedIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                onClick={() => toggleOption(opt.id)}
                className={[
                  'w-full rounded-xl border px-4 py-3 text-left text-sm transition-colors',
                  selected
                    ? 'border-brand-400 bg-brand-50 text-brand-800 dark:border-brand-600 dark:bg-brand-950/30 dark:text-brand-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-brand-700 dark:hover:bg-brand-950/20',
                ].join(' ')}
              >
                <div className="flex gap-2">
                  <span className="font-medium shrink-0">
                    {String.fromCharCode(64 + opt.position)}.
                  </span>
                  <OptionContent
                    optionText={opt.optionText}
                    optionImageUrl={opt.optionImageUrl}
                    latexContent={opt.latexContent}
                  />
                </div>
              </button>
            );
          })}
      </div>
    </div>
  );
}

// ─── Submit Modal ─────────────────────────────────────────────────────────────

function SubmitModal({
  questions,
  responses,
  markedIds,
  submitting,
  onConfirm,
  onCancel,
}: {
  questions: TestQuestionDto[];
  responses: Map<string, SelectedAnswer | null>;
  markedIds: Set<string>;
  submitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const attempted = questions.filter((q) => isAnswered(responses.get(q.id))).length;
  const marked = questions.filter((q) => markedIds.has(q.id)).length;
  const notAttempted = questions.length - attempted;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl mx-4 dark:bg-slate-800">
        <h2 className="text-lg font-bold text-slate-900 mb-2 dark:text-white">Submit Exam?</h2>
        <p className="text-sm text-slate-500 mb-6 dark:text-slate-400">
          Once submitted, you cannot make changes.
        </p>

        <div className="space-y-3 mb-6">
          <SumRow label="Attempted" value={attempted} color="text-green-700 dark:text-green-400" />
          <SumRow label="Not Attempted" value={notAttempted} color="text-red-600 dark:text-red-400" />
          <SumRow label="Marked for Review" value={marked} color="text-orange-500 dark:text-orange-400" />
          <SumRow label="Total Questions" value={questions.length} color="text-slate-700 dark:text-slate-200" />
        </div>

        {notAttempted > 0 && (
          <div className="mb-5 rounded-xl bg-yellow-50 border border-yellow-200 px-4 py-3 text-xs text-yellow-700 dark:bg-yellow-950/30 dark:border-yellow-900 dark:text-yellow-400">
            You have {notAttempted} unattempted question{notAttempted > 1 ? 's' : ''}. Unattempted questions score 0.
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={submitting}
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Review Again
          </button>
          <button
            onClick={onConfirm}
            disabled={submitting}
            className="flex-1 rounded-xl bg-brand-700 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 transition-colors disabled:opacity-60 dark:bg-brand-600 dark:hover:bg-brand-700"
          >
            {submitting ? 'Submitting...' : 'Confirm Submit'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SumRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-slate-50 dark:border-slate-700">
      <span className="text-sm text-slate-600 dark:text-slate-300">{label}</span>
      <span className={`text-sm font-bold ${color}`}>{value}</span>
    </div>
  );
}

// ─── Main ExamRunner ──────────────────────────────────────────────────────────

export function ExamRunnerPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState<AttemptWithDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Core exam state
  const [responses, setResponses] = useState<Map<string, SelectedAnswer | null>>(new Map());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [markedIds, setMarkedIds] = useState<Set<string>>(new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  // What the student sees about autosave: every answer is sent the moment it
  // changes; 'retrying' means a save failed and will be resent.
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'retrying'>('idle');
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [showSubmit, setShowSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const autosaveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingSaveRef = useRef<Set<string>>(new Set());
  // Latest answers, for retries: a flush must resend the CURRENT answer, never
  // one captured by an older render.
  const responsesRef = useRef(responses);
  responsesRef.current = responses;
  const inFlightRef = useRef(0);
  // Every save request goes through this queue so they always land at the
  // server in the order they were made — prevents an in-flight request
  // carrying a stale answer from overwriting a newer one that finished first.
  const saveQueueRef = useRef(createRequestQueue());
  // Stable refs so intervals always call the latest callbacks without restarting
  const flushPendingSaveRef = useRef<() => void>(() => {});
  const handleAutoSubmitRef = useRef<() => void>(() => {});

  // Records leaving the exam (tab/app switch, focus loss, closing the page)
  // and screenshot shortcuts from the moment the exam is on screen.
  const integrity = useExamIntegrity(attemptId, !!attempt && !loading);

  // ── Load attempt on mount ───────────────────────────────────────────────────
  useEffect(() => {
    if (!attemptId) return;

    getAttempt(attemptId)
      .then((data) => {
        if (data.status === 'SUBMITTED' || data.status === 'EXPIRED') {
          navigate(ROUTES.STUDENT_RESULT(attemptId), { replace: true });
          return;
        }

        const localState = loadLocalState(attemptId);

        // Restore responses from server
        const resMap = new Map<string, SelectedAnswer | null>();
        for (const q of data.questions) {
          const serverResp = data.responses.find((r) => r.testQuestionId === q.id);
          resMap.set(q.id, serverResp?.selectedAnswerJson ?? null);
        }

        setAttempt(data);
        setResponses(resMap);
        setCurrentIndex(Math.min(localState.currentIndex, data.questions.length - 1));
        setMarkedIds(new Set(localState.markedIds));
        setTimeRemaining(calcRemaining(data.test.scheduledAt, data.test.durationMinutes));
        setLoading(false);
      })
      .catch(() => {
        setLoadError('Failed to load exam. Please refresh.');
        setLoading(false);
      });
  }, [attemptId, navigate]);

  // ── Countdown timer ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!attempt || loading) return;

    countdownRef.current = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(countdownRef.current!);
          handleAutoSubmitRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdownRef.current!);
  }, [attempt, loading]);

  // ── A failed save is retried after 5 s, not left for the 30 s tick ──────────
  useEffect(() => {
    if (saveState !== 'retrying') return;
    const t = setTimeout(() => flushPendingSaveRef.current(), 5_000);
    return () => clearTimeout(t);
  }, [saveState]);

  // ── 30-second autosave — started once, never restarted on answer changes ────
  useEffect(() => {
    if (!attempt || loading) return;

    autosaveTimerRef.current = setInterval(() => {
      flushPendingSaveRef.current();
    }, 30_000);

    return () => clearInterval(autosaveTimerRef.current!);
  }, [attempt, loading]);

  // ── Persist local state on index/marked changes ─────────────────────────────
  useEffect(() => {
    if (!attemptId || loading) return;
    saveLocalState(attemptId, { currentIndex, markedIds: Array.from(markedIds) });
  }, [currentIndex, markedIds, attemptId, loading]);

  // ─── Save queue ───────────────────────────────────────────────────────────────
  // Enqueues a save through the FIFO request queue so it only fires after every
  // earlier save has finished — guarantees the server always sees answers in
  // the order the student made them, so a slow older request can never clobber
  // a newer one. Ordering guarantee is covered by src/lib/requestQueue.test.ts.
  const enqueueSave = useCallback(
    (payload: { testQuestionId: string; selectedAnswerJson: SelectedAnswer | null }[]) => {
      if (!attemptId || payload.length === 0) return saveQueueRef.current.settled();
      const ids = payload.map((p) => p.testQuestionId);
      inFlightRef.current++;
      setSaveState('saving');
      return saveQueueRef.current.enqueue(async () => {
        try {
          await saveResponses(attemptId, payload);
        } catch {
          // Re-queue on failure so the next flush retries them
          ids.forEach((id) => pendingSaveRef.current.add(id));
        } finally {
          inFlightRef.current--;
          if (inFlightRef.current === 0) {
            setSaveState(pendingSaveRef.current.size > 0 ? 'retrying' : 'saved');
          }
        }
      });
    },
    [attemptId],
  );

  // ─── Autosave flush ─────────────────────────────────────────────────────────
  // Returns a promise that resolves once this flush (and every save queued
  // before it) has settled, so callers (e.g. submit) can await actual
  // completion instead of just firing the request and moving on.
  const flushPendingSave = useCallback(() => {
    if (pendingSaveRef.current.size === 0) return saveQueueRef.current.settled();
    const ids = Array.from(pendingSaveRef.current);
    pendingSaveRef.current = new Set();

    const payload = ids.map((qId) => ({
      testQuestionId: qId,
      selectedAnswerJson: responsesRef.current.get(qId) ?? null,
    }));

    return enqueueSave(payload);
  }, [enqueueSave]);

  // Keep ref in sync so the stable autosave interval always calls the latest flush
  flushPendingSaveRef.current = flushPendingSave;

  // ─── Answer change ───────────────────────────────────────────────────────────
  const handleAnswerChange = useCallback(
    (qId: string, answer: SelectedAnswer | null) => {
      setResponses((prev) => {
        const next = new Map(prev);
        next.set(qId, answer);
        return next;
      });
      // Send through the same ordered queue instead of a separate fire-and-forget
      // call — avoids two unordered in-flight requests racing for this question.
      pendingSaveRef.current.delete(qId);
      enqueueSave([{ testQuestionId: qId, selectedAnswerJson: answer }]);
    },
    [enqueueSave],
  );

  // ─── Navigation ──────────────────────────────────────────────────────────────
  const goTo = useCallback(
    (index: number) => {
      if (!attempt) return;
      flushPendingSave();
      setCurrentIndex(Math.max(0, Math.min(index, attempt.questions.length - 1)));
    },
    [attempt, flushPendingSave],
  );

  const openSubmit = useCallback(() => setShowSubmit(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  // Palette data, recomputed only when answers or marks change.
  const questionIds = useMemo(() => attempt?.questions.map((q) => q.id) ?? [], [attempt]);
  const statuses = useMemo(
    () => questionIds.map((id) => paletteStatus(id, responses, markedIds)),
    [questionIds, responses, markedIds],
  );
  const summary = useMemo(
    () => summarisePalette(questionIds, responses, markedIds),
    [questionIds, responses, markedIds],
  );

  const handleToggleMark = () => {
    if (!attempt) return;
    const qId = attempt.questions[currentIndex].id;
    setMarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  // ─── Submit ───────────────────────────────────────────────────────────────────
  const handleAutoSubmit = useCallback(async () => {
    if (!attemptId) return;
    await integrity.beginSubmit();
    try {
      // Wait for the last answer(s) to actually land before scoring — otherwise
      // the attempt can be submitted while a save is still in flight, and the
      // question gets scored as unattempted. enqueueSave never rejects (failures
      // are caught and re-queued), so this can't hang the submit on an error.
      await flushPendingSave();
      await submitAttempt(attemptId);
      integrity.endSubmit(true);
      clearLocalState(attemptId);
      navigate(ROUTES.STUDENT_RESULT(attemptId), { replace: true });
    } catch {
      // Submit failed — getAttempt will auto-expire on next load
      integrity.endSubmit(false);
    }
  }, [attemptId, navigate, flushPendingSave, integrity]);
  // Keep ref in sync so the countdown interval always calls the latest auto-submit
  handleAutoSubmitRef.current = handleAutoSubmit;

  const handleConfirmSubmit = async () => {
    if (!attemptId) return;
    setSubmitting(true);
    await integrity.beginSubmit();
    try {
      // Wait for the last answer(s) to actually land before scoring — see
      // handleAutoSubmit for why this must be awaited, not fire-and-forget.
      await flushPendingSave();
      await submitAttempt(attemptId);
      integrity.endSubmit(true);
      clearLocalState(attemptId);
      navigate(ROUTES.STUDENT_RESULT(attemptId), { replace: true });
    } catch (err: unknown) {
      const raw = (err as { response?: { data?: { error?: unknown } } })?.response?.data?.error;
      // Still suspended: some browsers blur the window for alert(), which
      // must not be recorded as the student leaving the exam.
      alert(typeof raw === 'string' ? raw : 'Submission failed. Please try again.');
      integrity.endSubmit(false);
      setSubmitting(false);
      setShowSubmit(false);
    }
  };

  // ─── Loading / error states ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-white text-slate-400 text-sm dark:bg-slate-900 dark:text-slate-500">
        Loading exam...
      </div>
    );
  }

  if (loadError || !attempt) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-white dark:bg-slate-900">
        <div className="rounded-xl border border-red-200 bg-red-50 px-6 py-4 text-sm text-red-700 max-w-sm text-center dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
          {loadError ?? 'Exam not found.'}
        </div>
      </div>
    );
  }

  const { questions } = attempt;
  const currentQ = questions[currentIndex];
  const currentAnswer = responses.get(currentQ.id) ?? null;
  const isMarked = markedIds.has(currentQ.id);

  const timerWarning = timeRemaining < 300;
  const timerCritical = timeRemaining < 60;

  const btn =
    'inline-flex items-center justify-center gap-1 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40 md:py-2 md:text-xs';

  return (
    <div className="fixed inset-0 flex flex-col bg-slate-50 overflow-hidden dark:bg-slate-950">
      {/* ── Top bar ── */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 shadow-sm sm:px-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
            {attempt.test.name}
          </h1>
          <SaveIndicator state={saveState} />
        </div>
        <div
          className={[
            'flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-bold tabular-nums sm:px-4',
            timerCritical
              ? 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400'
              : timerWarning
                ? 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-400'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
          ].join(' ')}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          {formatTime(timeRemaining)}
        </div>
        {/* Phones: the palette lives behind this button. */}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={`All questions: ${summary.answered} of ${summary.total} answered`}
          aria-haspopup="dialog"
          aria-expanded={paletteOpen}
          className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 md:hidden dark:border-slate-700 dark:text-slate-200"
        >
          <span className="tabular-nums">
            {summary.answered}/{summary.total}
          </span>
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </header>

      {integrity.incidents > 0 && (
        <div
          role="alert"
          className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400"
        >
          ⚑ Leaving the exam screen or taking a screenshot was recorded{' '}
          {integrity.incidents === 1 ? 'once' : `${integrity.incidents} times`}. Your teacher will see this.
        </div>
      )}

      {/* ── Main area ── */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Question (scrolls on its own, so the buttons below never move off screen) */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <span className="rounded-full bg-brand-700 px-3 py-0.5 text-xs font-bold text-white dark:bg-brand-600">
                Q{currentIndex + 1}
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {currentIndex + 1} / {questions.length}
              </span>
              {isMarked && (
                <span className="rounded-full bg-yellow-100 px-2 py-0.5 text-[11px] font-semibold text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300">
                  Marked for review
                </span>
              )}
              <span className="ml-auto text-xs text-slate-400 capitalize dark:text-slate-500">
                {currentQ.questionType.toLowerCase().replace('_', ' ')}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-800/60">
              <QuestionPanel
                question={currentQ}
                answer={currentAnswer}
                onChange={(ans) => handleAnswerChange(currentQ.id, ans)}
              />
            </div>
          </div>

          {/* Action bar — phones: Prev | Review | Next, full width at the bottom */}
          <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-6 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => goTo(currentIndex - 1)}
              disabled={currentIndex === 0}
              className={`${btn} order-1 flex-1 border-slate-200 bg-white text-slate-600 hover:bg-slate-50 md:order-2 md:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700`}
            >
              ← <span>Prev<span className="hidden md:inline">ious</span></span>
            </button>
            <button
              type="button"
              onClick={handleToggleMark}
              aria-pressed={isMarked}
              className={[
                btn,
                'order-2 flex-1 md:order-1 md:mr-auto md:flex-none',
                isMarked
                  ? 'border-yellow-400 bg-yellow-400 text-slate-900 hover:bg-yellow-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-yellow-300 hover:bg-yellow-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-yellow-700 dark:hover:bg-yellow-950/20',
              ].join(' ')}
            >
              {isMarked ? '★' : '☆'} <span>Review<span className="hidden md:inline">{isMarked ? 'ed' : ' later'}</span></span>
            </button>
            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => goTo(currentIndex + 1)}
                className={`${btn} order-3 flex-1 border-brand-700 bg-brand-700 text-white hover:bg-brand-800 md:flex-none dark:border-brand-600 dark:bg-brand-600 dark:hover:bg-brand-700`}
              >
                <span><span className="hidden md:inline">Save &amp; </span>Next</span> →
              </button>
            ) : (
              <button
                type="button"
                onClick={openSubmit}
                className={`${btn} order-3 flex-1 border-green-600 bg-green-600 text-white hover:bg-green-700 md:flex-none dark:border-green-700 dark:bg-green-700 dark:hover:bg-green-600`}
              >
                Submit
              </button>
            )}
          </div>
        </div>

        {/* ── Question palette: sidebar on laptops ── */}
        <aside className="hidden md:flex w-72 shrink-0 flex-col border-l border-slate-200 bg-white p-4 overflow-y-auto dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Question Palette
          </h2>
          <QuestionPalette statuses={statuses} summary={summary} currentIndex={currentIndex} onGo={goTo} />
          <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={openSubmit}
              className="w-full rounded-xl bg-green-600 py-2.5 text-xs font-semibold text-white hover:bg-green-700 transition-colors dark:bg-green-700 dark:hover:bg-green-600"
            >
              Submit Exam
            </button>
          </div>
        </aside>
      </div>

      {/* ── Question palette: drawer on phones ── */}
      <QuestionPaletteDrawer
        open={paletteOpen}
        onClose={closePalette}
        onSubmit={openSubmit}
        statuses={statuses}
        summary={summary}
        currentIndex={currentIndex}
        onGo={goTo}
      />

      {/* Submit modal */}
      {showSubmit && (
        <SubmitModal
          questions={questions}
          responses={responses}
          markedIds={markedIds}
          submitting={submitting}
          onConfirm={handleConfirmSubmit}
          onCancel={() => setShowSubmit(false)}
        />
      )}
    </div>
  );
}

function SaveIndicator({ state }: { state: 'idle' | 'saving' | 'saved' | 'retrying' }) {
  if (state === 'idle') return null;
  const text = { saving: 'Saving…', saved: '✓ All answers saved', retrying: 'Not saved yet — retrying…' }[state];
  const color =
    state === 'retrying'
      ? 'text-amber-600 dark:text-amber-400'
      : state === 'saved'
        ? 'text-green-600 dark:text-green-400'
        : 'text-slate-400 dark:text-slate-500';
  return (
    <p className={`text-[11px] leading-tight ${color}`} aria-live="polite">
      {text}
    </p>
  );
}
