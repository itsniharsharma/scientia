import { memo, useEffect, useRef } from 'react';
import type { PaletteStatus, PaletteSummary } from '../../lib/questionPalette';

// ─── One question cell ───────────────────────────────────────────────────────

function cellClass({ answered, marked }: PaletteStatus, active: boolean): string {
  const base =
    'relative aspect-square w-full rounded-lg border text-xs font-semibold flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';
  const ring = active ? ' ring-2 ring-brand-700 ring-offset-2 dark:ring-brand-400 dark:ring-offset-ink-900' : '';
  if (marked) return `${base}${ring} bg-saffron-400 border-saffron-400 text-ink-900`;
  if (answered) return `${base}${ring} bg-brand-500 border-brand-500 text-white`;
  return `${base}${ring} bg-white border-ink-300 text-ink-600 hover:border-brand-400 dark:bg-ink-800 dark:border-ink-600 dark:text-ink-300`;
}

function describe({ answered, marked }: PaletteStatus): string {
  if (marked && answered) return 'marked for review, answered';
  if (marked) return 'marked for review';
  return answered ? 'answered' : 'not answered';
}

const PaletteCell = memo(
  function PaletteCell({
    index,
    status,
    active,
    onGo,
  }: {
    index: number;
    status: PaletteStatus;
    active: boolean;
    onGo: (index: number) => void;
  }) {
    return (
      <button
        type="button"
        onClick={() => onGo(index)}
        className={cellClass(status, active)}
        aria-label={`Question ${index + 1}, ${describe(status)}`}
        aria-current={active ? 'step' : undefined}
      >
        {index + 1}
        {status.marked && status.answered && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-500 dark:border-ink-900"
          />
        )}
      </button>
    );
  },
  (a, b) =>
    a.active === b.active &&
    a.status.answered === b.status.answered &&
    a.status.marked === b.status.marked &&
    a.onGo === b.onGo,
);

// ─── Grid + legend + counts ──────────────────────────────────────────────────

export function QuestionPalette({
  statuses,
  summary,
  currentIndex,
  onGo,
}: {
  statuses: PaletteStatus[];
  summary: PaletteSummary;
  currentIndex: number;
  onGo: (index: number) => void;
}) {
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-2 text-center">
        <Count label="Answered" value={summary.answered} swatch="bg-brand-500 border-brand-500" />
        <Count label="For review" value={summary.marked} swatch="bg-saffron-400 border-saffron-400" />
        <Count
          label="Not answered"
          value={summary.notAnswered}
          swatch="bg-white border-ink-300 dark:bg-ink-800 dark:border-ink-600"
        />
      </dl>

      <div className="grid grid-cols-5 gap-2 p-1">
        {statuses.map((status, i) => (
          <PaletteCell key={i} index={i} status={status} active={i === currentIndex} onGo={onGo} />
        ))}
      </div>

      <p className="flex items-center gap-1.5 text-[11px] text-ink-500 dark:text-ink-400">
        <span className="relative inline-block h-3.5 w-3.5 rounded border border-saffron-400 bg-saffron-400">
          <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-brand-500" />
        </span>
        Marked for review with an answer saved; it is still scored.
      </p>
    </div>
  );
}

function Count({ label, value, swatch }: { label: string; value: number; swatch: string }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-ink-50 px-1 py-2 dark:border-ink-800 dark:bg-ink-800/60">
      <dd className="text-base font-bold text-ink-800 tabular-nums dark:text-ink-100">{value}</dd>
      <dt className="mt-0.5 flex items-center justify-center gap-1 text-[10px] text-ink-500 dark:text-ink-400">
        <span className={`inline-block h-2.5 w-2.5 rounded-sm border ${swatch}`} />
        {label}
      </dt>
    </div>
  );
}

// ─── Phone drawer ────────────────────────────────────────────────────────────

export function QuestionPaletteDrawer({
  open,
  onClose,
  onSubmit,
  ...palette
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: () => void;
} & Parameters<typeof QuestionPalette>[0]) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-labelledby="palette-title">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div className="absolute inset-y-0 right-0 flex w-[86%] max-w-sm flex-col bg-white shadow-2xl dark:bg-ink-900">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-ink-200 px-4 dark:border-ink-800">
          <h2 id="palette-title" className="text-sm font-semibold text-ink-800 dark:text-ink-100">
            All questions
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close question list"
            className="-mr-2 rounded-lg p-2 text-ink-500 hover:bg-ink-100 dark:text-ink-400 dark:hover:bg-ink-800"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <QuestionPalette
            {...palette}
            onGo={(i) => {
              palette.onGo(i);
              onClose();
            }}
          />
        </div>

        <div className="shrink-0 border-t border-ink-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-ink-800">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSubmit();
            }}
            className="w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 dark:bg-brand-700 dark:hover:bg-brand-600"
          >
            Submit Exam
          </button>
        </div>
      </div>
    </div>
  );
}
