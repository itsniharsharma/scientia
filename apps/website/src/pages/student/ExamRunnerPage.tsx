import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { getAttempt, saveResponses, submitAttempt, apiErrorCode } from '../../lib/attempts.api';
import { useExamIntegrity } from '../../lib/useExamIntegrity';
import { ROUTES } from '../../routes';
import type { AttemptWithDetailsDto, ExamQuestionDto, SelectedAnswer } from '../../types/attempt';
import { QuestionContent } from '../../components/QuestionContent';
import { OptionContent } from '../../components/OptionContent';
import { QuestionPalette, QuestionPaletteDrawer } from '../../components/exam/QuestionPalette';
import { isAnswered, paletteStatus, summarisePalette } from '../../lib/questionPalette';
import { createServerClock, secondsLeft, type ServerClock } from '../../lib/serverClock';
import {
  createAnswerOutbox,
  classifySaveError,
  loadUnsaved,
  type AnswerOutbox,
  type KeyValueStorage,
  type OutboxStatus,
} from '../../lib/answerOutbox';

// ─── Device storage (never allowed to crash the exam) ─────────────────────────

function safeStorage(): KeyValueStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

const positionKey = (id: string) => `exam_state_${id}`;

function loadPosition(attemptId: string): number {
  try {
    const raw = safeStorage()?.getItem(positionKey(attemptId));
    const n = raw ? (JSON.parse(raw) as { currentIndex?: unknown }).currentIndex : 0;
    return Number.isInteger(n) ? (n as number) : 0;
  } catch {
    return 0;
  }
}

function savePosition(attemptId: string, currentIndex: number) {
  try {
    safeStorage()?.setItem(positionKey(attemptId), JSON.stringify({ currentIndex }));
  } catch {
    // Storage full or blocked: losing the position on reload is harmless.
  }
}

function forgetDevice(attemptId: string) {
  try {
    safeStorage()?.removeItem(positionKey(attemptId));
  } catch {
    /* ignore */
  }
}

// ─── Time ─────────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// At the deadline every student's screen submits at once. Spreading those
// submits over a few seconds keeps the server from being hit by all of them
// in the same instant; the server accepts them for 30 s after the deadline.
const BELL_JITTER_MS = 5_000;
// How long a submit waits for unsent answers before going ahead.
const SUBMIT_FLUSH_WAIT_MS = 12_000;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─── Integer answer ───────────────────────────────────────────────────────────

// Whole numbers only. A decimal used to be cut down silently (2.5 saved as 2,
// 1e3 as 1), and a mouse wheel over a focused number box changed the answer.
// Now the box takes text, accepts only an optional minus and digits, and says
// so when something else is typed; the last valid answer stays saved.
function IntegerAnswerInput({
  value,
  disabled,
  onChange,
}: {
  value: number | null;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  const [error, setError] = useState<string | null>(null);

  const accept = (text: string) => {
    setDraft(text);
    const t = text.trim();
    if (t === '') {
      setError(null);
      onChange(null);
      return;
    }
    if (t === '-') {
      setError(null);
      return;
    }
    if (!/^-?\d+$/.test(t)) {
      setError('Whole numbers only (no decimals or letters). Your last valid answer is still saved.');
      return;
    }
    const n = Number(t);
    if (!Number.isSafeInteger(n) || Math.abs(n) > 1_000_000_000) {
      setError('That number is too large.');
      return;
    }
    setError(null);
    onChange(n);
  };

  return (
    <div>
      <label className="block text-sm font-medium text-slate-600 mb-2 dark:text-slate-300">
        Enter your answer (a whole number):
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => accept(draft.startsWith('-') ? draft.slice(1) : `-${draft}`)}
          aria-label="Make the number negative or positive"
          className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 text-lg font-semibold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
        >
          ±
        </button>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          value={draft}
          onChange={(e) => accept(e.target.value)}
          aria-invalid={!!error}
          className="h-11 w-44 rounded-xl border border-slate-200 px-4 text-base text-slate-900 outline-none focus:ring-2 focus:ring-brand-700 focus:ring-offset-1 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:ring-brand-500 dark:focus:ring-offset-slate-800"
          placeholder="e.g. 42"
        />
      </div>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      {draft !== '' && !disabled && (
        <button
          type="button"
          onClick={() => accept('')}
          className="mt-3 text-xs font-semibold text-slate-500 underline underline-offset-2 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
        >
          Clear response
        </button>
      )}
    </div>
  );
}

// ─── Question renderer ────────────────────────────────────────────────────────

function QuestionPanel({
  question,
  answer,
  locked,
  onChange,
}: {
  question: ExamQuestionDto;
  answer: SelectedAnswer | null;
  locked: boolean;
  onChange: (ans: SelectedAnswer | null) => void;
}) {
  const content = (
    <QuestionContent
      questionText={question.questionText}
      questionImageUrl={question.questionImageUrl}
      latexContent={question.latexContent}
    />
  );

  if (question.questionType === 'INTEGER') {
    return (
      <div className="space-y-4">
        {content}
        <IntegerAnswerInput
          key={question.id}
          value={answer?.type === 'integer' ? answer.value : null}
          disabled={locked}
          onChange={(v) => onChange(v === null ? null : { type: 'integer', value: v })}
        />
      </div>
    );
  }

  const selectedIds: string[] = answer?.type === 'choice' ? answer.optionIds : [];

  const toggleOption = (optId: string) => {
    if (locked) return;
    if (question.questionType === 'SINGLE_CHOICE') {
      // Tapping the chosen option again does nothing: an accidental double
      // tap on a phone used to erase the answer. "Clear response" does that.
      if (selectedIds[0] !== optId) onChange({ type: 'choice', optionIds: [optId] });
    } else {
      const next = selectedIds.includes(optId)
        ? selectedIds.filter((id) => id !== optId)
        : [...selectedIds, optId];
      onChange(next.length > 0 ? { type: 'choice', optionIds: next } : null);
    }
  };

  return (
    <div className="space-y-4">
      {content}
      {question.questionType === 'MULTI_CHOICE' && (
        <p className="text-xs text-slate-400 dark:text-slate-500">Select all that apply</p>
      )}
      <div className="space-y-2.5">
        {[...question.optionsJson]
          .sort((a, b) => a.position - b.position)
          .map((opt) => {
            const selected = selectedIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleOption(opt.id)}
                disabled={locked}
                aria-pressed={selected}
                className={[
                  'w-full rounded-xl border px-4 py-3 text-left text-sm transition-colors disabled:cursor-not-allowed',
                  selected
                    ? 'border-brand-400 bg-brand-50 text-brand-800 dark:border-brand-600 dark:bg-brand-950/30 dark:text-brand-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-brand-700 dark:hover:bg-brand-950/20',
                ].join(' ')}
              >
                <div className="flex gap-2">
                  <span className="font-medium shrink-0">{String.fromCharCode(64 + opt.position)}.</span>
                  <OptionContent
                    optionText={opt.optionText}
                    optionImageUrl={opt.optionImageUrl}
                    latexContent={opt.latexContent ?? null}
                  />
                </div>
              </button>
            );
          })}
      </div>
      {selectedIds.length > 0 && !locked && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs font-semibold text-slate-500 underline underline-offset-2 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
        >
          Clear response
        </button>
      )}
    </div>
  );
}

// ─── Submit Modal ─────────────────────────────────────────────────────────────

function SubmitModal({
  answered,
  marked,
  total,
  unsaved,
  submitting,
  error,
  onConfirm,
  onRetrySave,
  onCancel,
}: {
  answered: number;
  marked: number;
  total: number;
  unsaved: number;
  submitting: boolean;
  error: string | null;
  onConfirm: () => void;
  onRetrySave: () => void;
  onCancel: () => void;
}) {
  const notAttempted = total - answered;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl mx-4 sm:p-8 dark:bg-slate-800">
        <h2 className="text-lg font-bold text-slate-900 mb-2 dark:text-white">Submit Exam?</h2>
        <p className="text-sm text-slate-500 mb-6 dark:text-slate-400">Once submitted, you cannot make changes.</p>

        <div className="space-y-3 mb-6">
          <SumRow label="Attempted" value={answered} color="text-green-700 dark:text-green-400" />
          <SumRow label="Not Attempted" value={notAttempted} color="text-red-600 dark:text-red-400" />
          <SumRow label="Marked for Review" value={marked} color="text-yellow-600 dark:text-yellow-400" />
          <SumRow label="Total Questions" value={total} color="text-slate-700 dark:text-slate-200" />
        </div>

        {unsaved > 0 && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
            <p className="font-semibold">
              {unsaved} answer{unsaved > 1 ? 's have' : ' has'} not reached the server yet.
            </p>
            <p className="mt-1">Check your internet and tap “Retry saving”. If you submit now, {unsaved > 1 ? 'they' : 'it'} will not count.</p>
            <button
              type="button"
              onClick={onRetrySave}
              disabled={submitting}
              className="mt-2 rounded-lg border border-red-300 px-3 py-1.5 font-semibold hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:hover:bg-red-950/50"
            >
              Retry saving
            </button>
          </div>
        )}

        {unsaved === 0 && notAttempted > 0 && (
          <div className="mb-5 rounded-xl bg-yellow-50 border border-yellow-200 px-4 py-3 text-xs text-yellow-700 dark:bg-yellow-950/30 dark:border-yellow-900 dark:text-yellow-400">
            You have {notAttempted} unattempted question{notAttempted > 1 ? 's' : ''}. Unattempted questions score 0.
          </div>
        )}

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Review Again
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="flex-1 rounded-xl bg-brand-700 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 transition-colors disabled:opacity-60 dark:bg-brand-600 dark:hover:bg-brand-700"
          >
            {submitting ? 'Submitting…' : unsaved > 0 ? 'Submit anyway' : 'Confirm Submit'}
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

// ─── Time's up ────────────────────────────────────────────────────────────────

function TimeUpOverlay({ message, failed, onRetry }: { message: string; failed: boolean; onRetry: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 px-4" role="alertdialog" aria-modal="true" aria-live="assertive">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl dark:bg-slate-800">
        <p className="text-3xl" aria-hidden>
          ⏰
        </p>
        <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">Time's up</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{message}</p>
        {failed ? (
          <>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Your saved answers are safe on the server. Your result will be ready as soon as the connection is back.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 w-full rounded-xl bg-brand-700 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 dark:bg-brand-600"
            >
              Try again now
            </button>
          </>
        ) : (
          <div className="mx-auto mt-4 h-6 w-6 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" aria-hidden />
        )}
      </div>
    </div>
  );
}

// ─── Save status ──────────────────────────────────────────────────────────────

function SaveIndicator({ status, unsaved }: { status: OutboxStatus; unsaved: number }) {
  if (status === 'idle') return null;
  const view: Record<Exclude<OutboxStatus, 'idle'>, [string, string]> = {
    saving: ['Saving…', 'text-slate-400 dark:text-slate-500'],
    saved: ['✓ All answers saved', 'text-green-600 dark:text-green-400'],
    retrying: [
      `⚠ ${unsaved} not saved yet — retrying`,
      'text-amber-600 dark:text-amber-400',
    ],
    'signed-out': ['Signed out — answers kept on this device', 'text-red-600 dark:text-red-400'],
    closed: ['Time is over', 'text-red-600 dark:text-red-400'],
  };
  const [text, color] = view[status];
  return (
    <p className={`text-[11px] leading-tight ${color}`} aria-live="polite">
      {text}
    </p>
  );
}

// ─── Main ExamRunner ──────────────────────────────────────────────────────────

type Phase = 'exam' | 'time-up' | 'done';

export function ExamRunnerPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState<AttemptWithDetailsDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [answers, setAnswers] = useState<Map<string, SelectedAnswer | null>>(new Map());
  const [markedIds, setMarkedIds] = useState<Set<string>>(new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [phase, setPhase] = useState<Phase>('exam');
  const [timeUpMessage, setTimeUpMessage] = useState('Submitting your answers…');
  const [timeUpFailed, setTimeUpFailed] = useState(false);

  const [saveStatus, setSaveStatus] = useState<OutboxStatus>('idle');
  const [unsavedCount, setUnsavedCount] = useState(0);

  const [showSubmit, setShowSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const clockRef = useRef<ServerClock | null>(null);
  const outboxRef = useRef<AnswerOutbox | null>(null);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const markedRef = useRef(markedIds);
  markedRef.current = markedIds;
  const phaseRef = useRef<Phase>('exam');
  phaseRef.current = phase;

  const integrity = useExamIntegrity(attemptId, !!attempt);
  const integrityRef = useRef(integrity);
  integrityRef.current = integrity;

  const goToResult = useCallback(() => {
    if (!attemptId) return;
    setPhase('done');
    outboxRef.current?.clear();
    forgetDevice(attemptId);
    navigate(ROUTES.STUDENT_RESULT(attemptId), { replace: true });
  }, [attemptId, navigate]);

  // ── Load the attempt, sync the clock, restore unsent answers ──────────────
  useEffect(() => {
    if (!attemptId) return;
    let cancelled = false;
    const sentAt = Date.now();

    getAttempt(attemptId)
      .then((data) => {
        if (cancelled) return;
        if (data.status !== 'IN_PROGRESS') {
          goToResult();
          return;
        }
        clockRef.current = createServerClock(data.serverNow, sentAt, Date.now());

        // Server state, overlaid with anything this device changed but never
        // got confirmed (a crash, a closed app, a reload while offline).
        const ans = new Map<string, SelectedAnswer | null>();
        const marked = new Set<string>();
        for (const r of data.responses) {
          ans.set(r.testQuestionId, r.selectedAnswerJson);
          if (r.markedForReview) marked.add(r.testQuestionId);
        }
        const known = new Set(data.questions.map((q) => q.id));
        for (const [id, local] of loadUnsaved(safeStorage(), attemptId)) {
          if (!known.has(id)) continue;
          ans.set(id, local.answer);
          if (local.marked) marked.add(id);
          else marked.delete(id);
        }

        setAttempt(data);
        setAnswers(ans);
        setMarkedIds(marked);
        setCurrentIndex(Math.min(Math.max(0, loadPosition(attemptId)), data.questions.length - 1));
        setTimeLeft(secondsLeft(data.deadline, clockRef.current));
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load the exam. Check your internet and refresh the page.');
      });

    return () => {
      cancelled = true;
    };
  }, [attemptId, goToResult]);

  // ── Answer outbox ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!attempt || !attemptId) return;
    const outbox = createAnswerOutbox({
      attemptId,
      storage: safeStorage(),
      send: async (items) => {
        await saveResponses(attemptId, items);
      },
      classify: classifySaveError,
      onStatus: (status, unsaved) => {
        setSaveStatus(status);
        setUnsavedCount(unsaved);
      },
    });
    outboxRef.current = outbox;
    setUnsavedCount(outbox.unsaved().size);
    if (outbox.unsaved().size > 0) void outbox.flush();

    const online = () => outbox.retryNow();
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      outbox.dispose();
      outboxRef.current = null;
    };
  }, [attempt, attemptId]);

  // ── Submitting ────────────────────────────────────────────────────────────

  // The automatic submit at the deadline. Never leaves the student on a
  // frozen screen: it keeps retrying with a visible status, and once the
  // server says the attempt is closed it goes to the result.
  const finishAtDeadline = useCallback(async () => {
    if (!attemptId || phaseRef.current !== 'exam') return;
    setPhase('time-up');
    setShowSubmit(false);
    setPaletteOpen(false);
    setTimeUpFailed(false);
    setTimeUpMessage('Saving your last answers…');
    await integrityRef.current.beginSubmit();

    const outbox = outboxRef.current;
    if (outbox && outbox.unsaved().size > 0) {
      await withTimeout(outbox.flush(), SUBMIT_FLUSH_WAIT_MS, 'retry');
    }
    setTimeUpMessage('Submitting your answers…');
    await sleep(Math.random() * BELL_JITTER_MS);

    for (let tries = 0; ; tries++) {
      try {
        await submitAttempt(attemptId);
        integrityRef.current.endSubmit(true);
        goToResult();
        return;
      } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        // Already closed (by the server at the deadline, or another device):
        // the result exists — go there.
        if (apiErrorCode(err) === 'ATTEMPT_CLOSED' || status === 422 || status === 409) {
          integrityRef.current.endSubmit(true);
          goToResult();
          return;
        }
        if (tries >= 2) {
          setTimeUpFailed(true);
          setTimeUpMessage("Couldn't reach the server to submit.");
        }
        await sleep(Math.min(3_000 * (tries + 1), 15_000));
        if ((phaseRef.current as Phase) !== 'time-up') return;
      }
    }
  }, [attemptId, goToResult]);

  const finishRef = useRef(finishAtDeadline);
  finishRef.current = finishAtDeadline;

  // The server closed the attempt (time over, or a teacher's change): finish.
  useEffect(() => {
    if (saveStatus === 'closed' && phase === 'exam') void finishRef.current();
  }, [saveStatus, phase]);

  // ── Timer: always from the server-synced clock, never a tick counter ──────
  useEffect(() => {
    if (!attempt || phase !== 'exam') return;
    const update = () => {
      const clock = clockRef.current;
      if (!clock) return;
      const left = secondsLeft(attempt.deadline, clock);
      setTimeLeft(left);
      if (left <= 0) void finishRef.current();
    };
    update();
    const timer = setInterval(update, 500);
    // A phone coming back from sleep / another app: correct at once.
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [attempt, phase]);

  const handleConfirmSubmit = async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    await integrity.beginSubmit();
    try {
      // Wait for unsent answers to land before scoring them.
      const outbox = outboxRef.current;
      if (outbox && outbox.unsaved().size > 0) {
        await withTimeout(outbox.flush(), SUBMIT_FLUSH_WAIT_MS, 'retry');
      }
      await submitAttempt(attemptId);
      integrity.endSubmit(true);
      goToResult();
    } catch (err) {
      integrity.endSubmit(false);
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (apiErrorCode(err) === 'ATTEMPT_CLOSED' || status === 409) {
        // Already submitted (another device, or the server at the deadline).
        goToResult();
        return;
      }
      setSubmitError(
        (err as { response?: unknown })?.response
          ? 'The server could not submit right now. Your answers are saved — please try again.'
          : "Couldn't reach the server. Check your internet and try again — your answers are saved.",
      );
      setSubmitting(false);
    }
  };

  // ── Answering ─────────────────────────────────────────────────────────────

  const locked = phase !== 'exam';

  const handleAnswerChange = useCallback((qId: string, answer: SelectedAnswer | null) => {
    if (phaseRef.current !== 'exam') return;
    setAnswers((prev) => new Map(prev).set(qId, answer));
    outboxRef.current?.put(qId, { answer, marked: markedRef.current.has(qId) });
  }, []);

  const goTo = useCallback(
    (index: number) => {
      if (!attempt || !attemptId) return;
      const next = Math.max(0, Math.min(index, attempt.questions.length - 1));
      setCurrentIndex(next);
      savePosition(attemptId, next);
    },
    [attempt, attemptId],
  );

  const handleToggleMark = () => {
    if (!attempt || locked) return;
    const qId = attempt.questions[currentIndex].id;
    const marked = !markedIds.has(qId);
    setMarkedIds((prev) => {
      const next = new Set(prev);
      if (marked) next.add(qId);
      else next.delete(qId);
      return next;
    });
    outboxRef.current?.put(qId, { answer: answersRef.current.get(qId) ?? null, marked });
  };

  const openSubmit = useCallback(() => {
    setSubmitError(null);
    setShowSubmit(true);
  }, []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  const questionIds = useMemo(() => attempt?.questions.map((q) => q.id) ?? [], [attempt]);
  const statuses = useMemo(
    () => questionIds.map((id) => paletteStatus(id, answers, markedIds)),
    [questionIds, answers, markedIds],
  );
  const summary = useMemo(() => summarisePalette(questionIds, answers, markedIds), [questionIds, answers, markedIds]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (loadError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-white px-4 dark:bg-slate-900">
        <div className="max-w-sm rounded-xl border border-red-200 bg-red-50 px-6 py-4 text-center text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
          {loadError}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 block w-full rounded-lg bg-red-600 py-2 font-semibold text-white"
          >
            Refresh
          </button>
        </div>
      </div>
    );
  }

  if (!attempt) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-white text-slate-400 text-sm dark:bg-slate-900 dark:text-slate-500">
        Loading exam...
      </div>
    );
  }

  const { questions } = attempt;
  const currentQ = questions[currentIndex];
  const currentAnswer = answers.get(currentQ.id) ?? null;
  const isMarked = markedIds.has(currentQ.id);

  const timerWarning = timeLeft < 300;
  const timerCritical = timeLeft < 60;

  const btn =
    'inline-flex items-center justify-center gap-1 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40 md:py-2 md:text-xs';

  return (
    <div className="fixed inset-0 flex flex-col bg-slate-50 overflow-hidden dark:bg-slate-950">
      {/* ── Top bar ── */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 shadow-sm sm:px-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{attempt.test.name}</h1>
          <SaveIndicator status={saveStatus} unsaved={unsavedCount} />
        </div>
        <div
          role="timer"
          aria-label={`Time left ${formatTime(timeLeft)}`}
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
          {formatTime(timeLeft)}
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

      {saveStatus === 'signed-out' && (
        <div role="alert" className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400">
          You were signed out. Your answers are kept on this device.{' '}
          <Link to={ROUTES.STUDENT_LOGIN} className="underline">
            Sign in again
          </Link>{' '}
          and continue the test to send them.
        </div>
      )}

      {integrity.incidents > 0 && (
        <div
          role="alert"
          className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400"
        >
          ⚑ You left the exam screen {integrity.incidents === 1 ? 'once' : `${integrity.incidents} times`}. Your teacher can see this.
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
                key={currentQ.id}
                question={currentQ}
                answer={currentAnswer}
                locked={locked}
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
              disabled={locked}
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
                disabled={locked}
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
              disabled={locked}
              className="w-full rounded-xl bg-green-600 py-2.5 text-xs font-semibold text-white hover:bg-green-700 transition-colors disabled:opacity-50 dark:bg-green-700 dark:hover:bg-green-600"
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

      {showSubmit && phase === 'exam' && (
        <SubmitModal
          answered={summary.answered}
          marked={summary.marked}
          total={summary.total}
          unsaved={unsavedCount}
          submitting={submitting}
          error={submitError}
          onConfirm={handleConfirmSubmit}
          onRetrySave={() => outboxRef.current?.retryNow()}
          onCancel={() => setShowSubmit(false)}
        />
      )}

      {phase === 'time-up' && (
        <TimeUpOverlay
          message={timeUpMessage}
          failed={timeUpFailed}
          onRetry={() => {
            // Restart the finishing loop.
            setTimeUpFailed(false);
            setPhase('exam');
            phaseRef.current = 'exam';
            void finishRef.current();
          }}
        />
      )}
    </div>
  );
}
