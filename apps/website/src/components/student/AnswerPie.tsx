import { useState } from 'react';

// Correct / wrong / not answered as a donut. Colours were checked for
// colour-blind separation (green and red differ in lightness, not just hue);
// every slice is also named in the legend beside it, never colour alone.
export const PIE_SLICES = [
  { key: 'correct', label: 'Correct', stroke: 'stroke-brand-700 dark:stroke-brand-300', dot: 'bg-brand-700 dark:bg-brand-300' },
  { key: 'wrong', label: 'Wrong', stroke: 'stroke-red-400 dark:stroke-red-600', dot: 'bg-red-400 dark:bg-red-600' },
  { key: 'unattempted', label: 'Not answered', stroke: 'stroke-ink-300 dark:stroke-ink-600', dot: 'bg-ink-300 dark:bg-ink-600' },
] as const;

export type PieCounts = { correct: number; wrong: number; unattempted: number };

export function AnswerPie({
  counts,
  size = 120,
  thickness = 14,
  interactive = true,
}: {
  counts: PieCounts;
  size?: number;
  thickness?: number;
  interactive?: boolean;
}) {
  const [active, setActive] = useState<keyof PieCounts | null>(null);
  const total = counts.correct + counts.wrong + counts.unattempted;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const shown = PIE_SLICES.filter((s) => counts[s.key] > 0);
  // 2px of surface between slices; none when one slice fills the ring.
  const gap = shown.length > 1 ? 2 : 0;

  let offset = 0;
  const arcs = shown.map((s) => {
    const len = (counts[s.key] / total) * c;
    const arc = { ...s, dash: Math.max(0, len - gap), offset };
    offset += len;
    return arc;
  });

  const focus = active ? PIE_SLICES.find((s) => s.key === active)! : null;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" role="img" aria-label={pieLabel(counts)}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={thickness} className="stroke-ink-100 dark:stroke-ink-800" />
        {arcs.map((a) => (
          <circle
            key={a.key}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={active === a.key ? thickness + 4 : thickness}
            strokeDasharray={`${a.dash} ${c - a.dash}`}
            strokeDashoffset={-a.offset}
            className={`${a.stroke} transition-[stroke-width] duration-150 ${interactive ? 'cursor-pointer' : ''}`}
            onMouseEnter={interactive ? () => setActive(a.key) : undefined}
            onMouseLeave={interactive ? () => setActive(null) : undefined}
            onClick={interactive ? () => setActive((k) => (k === a.key ? null : a.key)) : undefined}
          >
            <title>{`${a.label}: ${counts[a.key]} of ${total}`}</title>
          </circle>
        ))}
      </svg>
      {interactive && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="tabular font-display text-2xl font-bold text-ink-900 dark:text-white">
            {focus ? counts[focus.key] : total}
          </span>
          <span className="text-[11px] leading-tight text-ink-500 dark:text-ink-400">
            {focus ? focus.label.toLowerCase() : 'questions'}
          </span>
        </div>
      )}
    </div>
  );
}

export function pieLabel(counts: PieCounts) {
  return `${counts.correct} correct, ${counts.wrong} wrong, ${counts.unattempted} not answered`;
}

/** Whole-number shares that always add up to 100 (largest remainder). */
export function sharePercents(counts: PieCounts): PieCounts {
  const keys = ['correct', 'wrong', 'unattempted'] as const;
  const total = keys.reduce((t, k) => t + counts[k], 0);
  if (total === 0) return { correct: 0, wrong: 0, unattempted: 0 };
  const exact = keys.map((k) => (counts[k] / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((t, n) => t + n, 0);
  for (const i of keys.map((_, i) => i).sort((a, b) => (exact[b] - out[b]) - (exact[a] - out[a]))) {
    if (left-- <= 0) break;
    out[i]++;
  }
  return { correct: out[0], wrong: out[1], unattempted: out[2] };
}
