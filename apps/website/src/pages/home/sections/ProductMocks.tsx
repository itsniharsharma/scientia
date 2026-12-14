// Product illustrations for the marketing pages, drawn in code so they stay
// sharp, match the real app and switch with the theme. Names and numbers are
// illustrative only.
import { Icon } from '../../../components/ui/Icon';

const PALETTE: ('a' | 'm' | 'ma' | 'n')[] = [
  'a', 'a', 'a', 'm', 'a', 'a', 'n', 'a', 'ma', 'a',
  'a', 'n', 'a', 'a', 'a', 'm', 'a', 'n', 'n', 'a',
  'a', 'a', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n',
];

function PaletteCell({ s, n, current }: { s: 'a' | 'm' | 'ma' | 'n'; n: number; current?: boolean }) {
  const cls =
    s === 'a'
      ? 'bg-brand-600 text-white'
      : s === 'm' || s === 'ma'
        ? 'bg-saffron-400 text-ink-900'
        : 'bg-white text-ink-500 ring-1 ring-inset ring-ink-200 dark:bg-ink-800 dark:text-ink-300 dark:ring-ink-700';
  return (
    <span className={`relative flex aspect-square items-center justify-center rounded-md text-[10px] font-semibold tabular ${cls} ${current ? 'outline outline-2 outline-offset-1 outline-ink-900 dark:outline-white' : ''}`}>
      {n}
      {s === 'ma' && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-brand-600 ring-1 ring-white" />}
    </span>
  );
}

/** Desktop exam screen. */
export function ExamMock() {
  return (
    <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-pop dark:border-ink-700 dark:bg-ink-900">
      <div className="flex items-center gap-1.5 border-b border-ink-100 bg-ink-50 px-4 py-2.5 dark:border-ink-800 dark:bg-ink-950">
        <span className="h-2.5 w-2.5 rounded-full bg-ink-200 dark:bg-ink-700" />
        <span className="h-2.5 w-2.5 rounded-full bg-ink-200 dark:bg-ink-700" />
        <span className="h-2.5 w-2.5 rounded-full bg-ink-200 dark:bg-ink-700" />
        <span className="ml-3 h-5 flex-1 rounded-md bg-white text-[10px] leading-5 text-ink-400 ring-1 ring-ink-100 dark:bg-ink-900 dark:ring-ink-800">
          <span className="pl-2">Schoolhunt · Exam in progress</span>
        </span>
      </div>
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3 dark:border-ink-800">
        <div>
          <p className="text-[13px] font-bold text-ink-900 dark:text-white">NEET Full Length Test · 04</p>
          <p className="text-[11px] text-ink-500">Physics · Chemistry · Biology</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-[11px] font-medium text-brand-700 sm:flex dark:text-brand-400">
            <Icon name="check" size={13} strokeWidth={2.5} /> All answers saved
          </span>
          <span className="rounded-lg bg-ink-900 px-2.5 py-1 font-mono text-[13px] font-bold text-white tabular dark:bg-white dark:text-ink-900">
            01:42:18
          </span>
        </div>
      </div>
      <div className="grid sm:grid-cols-[1fr_168px]">
        <div className="p-5">
          <div className="flex items-center gap-2">
            <span className="badge badge-gray">Q 9 / 180</span>
            <span className="text-[11px] text-ink-500">Single correct · +4 / −1</span>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-ink-800 dark:text-ink-100">
            A block of mass 2 kg rests on a rough incline of angle 30°. If the coefficient of static
            friction is 0.7, the frictional force acting on the block is
          </p>
          <div className="mt-4 space-y-2">
            {['9.8 N', '11.9 N', '13.7 N', '19.6 N'].map((o, i) => (
              <div
                key={o}
                className={[
                  'flex items-center gap-3 rounded-lg border px-3 py-2 text-[12px]',
                  i === 0
                    ? 'border-brand-600 bg-brand-50 font-semibold text-brand-900 dark:border-brand-500 dark:bg-brand-950/50 dark:text-brand-200'
                    : 'border-ink-200 text-ink-700 dark:border-ink-700 dark:text-ink-200',
                ].join(' ')}
              >
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${i === 0 ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300'}`}>
                  {String.fromCharCode(65 + i)}
                </span>
                {o}
              </div>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between">
            <span className="rounded-lg border border-ink-200 px-3 py-1.5 text-[11px] font-semibold text-ink-600 dark:border-ink-700 dark:text-ink-300">Previous</span>
            <span className="rounded-lg border border-saffron-300 bg-saffron-50 px-3 py-1.5 text-[11px] font-semibold text-saffron-700 dark:border-saffron-700/50 dark:bg-saffron-700/10 dark:text-saffron-300">Mark for review</span>
            <span className="rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white">Save &amp; next</span>
          </div>
        </div>
        <div className="hidden border-l border-ink-100 bg-ink-50/60 p-3.5 sm:block dark:border-ink-800 dark:bg-ink-950/40">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">Physics</p>
          <div className="mt-2 grid grid-cols-5 gap-1.5">
            {PALETTE.map((s, i) => (
              <PaletteCell key={i} s={s} n={i + 1} current={i === 8} />
            ))}
          </div>
          <div className="mt-3 space-y-1 text-[10px] text-ink-500">
            <p className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-brand-600" /> Answered 17</p>
            <p className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-saffron-400" /> For review 3</p>
            <p className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm ring-1 ring-ink-300" /> Not answered 10</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Test builder: chapters and counts. */
export function BuilderMock() {
  const rows = [
    ['Laws of Motion', 12, true],
    ['Work, Energy and Power', 10, true],
    ['Rotational Motion', 8, true],
    ['Gravitation', 0, false],
  ] as const;
  return (
    <div className="card overflow-hidden shadow-lift">
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3.5 dark:border-ink-800">
        <p className="text-sm font-bold text-ink-900 dark:text-white">New test · Physics</p>
        <span className="badge badge-gray">Step 2 of 3</span>
      </div>
      <div className="divide-y divide-ink-100 dark:divide-ink-800">
        {rows.map(([name, n, on]) => (
          <div key={name} className="flex items-center gap-3 px-5 py-3">
            <span className={`flex h-4 w-4 items-center justify-center rounded ${on ? 'bg-brand-600 text-white' : 'ring-1 ring-ink-300 dark:ring-ink-600'}`}>
              {on && <Icon name="check" size={11} strokeWidth={3} />}
            </span>
            <span className="flex-1 text-[13px] text-ink-800 dark:text-ink-100">{name}</span>
            <span className="w-16 rounded-md border border-ink-200 px-2 py-1 text-right text-[12px] font-semibold text-ink-700 tabular dark:border-ink-700 dark:text-ink-200">{n}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between bg-ink-50 px-5 py-3 dark:bg-ink-950/50">
        <p className="text-[12px] text-ink-500">30 questions · 60 min · +4 / −1</p>
        <span className="rounded-lg bg-brand-700 px-3 py-1.5 text-[12px] font-semibold text-white">Schedule test</span>
      </div>
    </div>
  );
}

/** Ranked results with an integrity flag. */
export function RankingMock() {
  const rows = [
    ['Aarav Sharma', 648, false],
    ['Diya Patel', 631, false],
    ['Kabir Mehta', 612, true],
    ['Ananya Rao', 597, false],
    ['Vihaan Gupta', 574, false],
  ] as const;
  return (
    <div className="card overflow-hidden shadow-lift">
      <div className="grid grid-cols-3 divide-x divide-ink-100 border-b border-ink-100 dark:divide-ink-800 dark:border-ink-800">
        {[['Highest', '648'], ['Average', '512.4'], ['Submitted', '148']].map(([k, v]) => (
          <div key={k} className="px-4 py-3">
            <p className="text-[11px] text-ink-500">{k}</p>
            <p className="font-display text-lg font-bold text-ink-900 tabular dark:text-white">{v}</p>
          </div>
        ))}
      </div>
      <div className="divide-y divide-ink-100 dark:divide-ink-800">
        {rows.map(([name, score, flag], i) => (
          <div key={name} className="flex items-center gap-3 px-4 py-2.5">
            <span className="w-5 text-[12px] font-bold text-ink-400 tabular">{i + 1}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-100 text-[11px] font-bold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
              {name.charAt(0)}
            </span>
            <span className="flex-1 text-[13px] font-medium text-ink-800 dark:text-ink-100">{name}</span>
            {flag && <span className="badge badge-red">Left screen 2×</span>}
            <span className="w-10 text-right text-[13px] font-bold text-ink-900 tabular dark:text-white">{score}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Phone exam screen. */
export function PhoneMock() {
  return (
    <div className="mx-auto w-[260px] rounded-[2.2rem] border-[7px] border-ink-700 bg-ink-700 shadow-pop ring-1 ring-white/10">
      <div className="overflow-hidden rounded-[1.7rem] bg-white dark:bg-ink-900">
        <div className="flex items-center justify-between bg-ink-900 px-4 pb-2.5 pt-4 text-white">
          <div>
            <p className="text-[11px] font-bold">JEE Main Mock · 07</p>
            <p className="text-[9px] text-ink-300">Q 23 of 75</p>
          </div>
          <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[12px] font-bold tabular">00:48:09</span>
        </div>
        <div className="p-4">
          <p className="text-[11px] leading-relaxed text-ink-800 dark:text-ink-100">
            The number of real solutions of x² − 5|x| + 6 = 0 is
          </p>
          <p className="mt-3 text-[10px] font-medium text-ink-500">Numerical answer</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 text-[12px] text-ink-600 dark:border-ink-700">±</span>
            <span className="flex h-8 flex-1 items-center rounded-lg border-2 border-brand-600 px-2.5 text-[13px] font-semibold text-ink-900 dark:text-white">4</span>
          </div>
          <p className="mt-2 flex items-center gap-1 text-[10px] font-medium text-brand-700 dark:text-brand-400">
            <Icon name="check" size={11} strokeWidth={2.5} /> Saved
          </p>
          <div className="mt-4 grid grid-cols-6 gap-1">
            {PALETTE.slice(0, 18).map((s, i) => (
              <PaletteCell key={i} s={s} n={i + 1} />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5 border-t border-ink-100 p-2.5 dark:border-ink-800">
          <span className="rounded-md border border-ink-200 py-1.5 text-center text-[10px] font-semibold text-ink-600 dark:border-ink-700 dark:text-ink-300">Prev</span>
          <span className="rounded-md border border-saffron-300 bg-saffron-50 py-1.5 text-center text-[10px] font-semibold text-saffron-700">Review</span>
          <span className="rounded-md bg-brand-700 py-1.5 text-center text-[10px] font-semibold text-white">Next</span>
        </div>
      </div>
    </div>
  );
}

/** What happens on a bad connection, as a timeline. */
export function ReliabilityMock() {
  const rows: { t: string; title: string; body: string; tone: 'ok' | 'warn' | 'done' }[] = [
    { t: '10:42:05', title: 'Network lost', body: '3 answers kept safely on the phone', tone: 'warn' },
    { t: '10:43:31', title: 'Back online', body: 'All 3 answers sent, nothing lost', tone: 'ok' },
    { t: '11:00:00', title: 'Time up', body: 'Submitted automatically and marked', tone: 'done' },
  ];
  const dot = { ok: 'bg-brand-600', warn: 'bg-saffron-400', done: 'bg-ink-900 dark:bg-white' };
  return (
    <div className="card overflow-hidden shadow-lift">
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3.5 dark:border-ink-800">
        <div>
          <p className="text-sm font-bold text-ink-900 dark:text-white">Ananya R. · Chemistry Unit Test</p>
          <p className="text-[12px] text-ink-500">Window 10:00 – 11:00 · joined 10:06</p>
        </div>
        <span className="badge badge-green">Submitted</span>
      </div>
      <ol className="relative px-5 py-5">
        <span aria-hidden="true" className="absolute bottom-9 left-[27px] top-9 w-px bg-ink-200 dark:bg-ink-700" />
        {rows.map((r) => (
          <li key={r.t} className="relative flex gap-4 py-3">
            <span className={`relative z-10 mt-1 h-3.5 w-3.5 shrink-0 rounded-full ring-4 ring-white dark:ring-ink-900 ${dot[r.tone]}`} />
            <div className="flex-1">
              <p className="text-[13px] font-semibold text-ink-900 dark:text-white">{r.title}</p>
              <p className="text-[12px] text-ink-500 dark:text-ink-400">{r.body}</p>
            </div>
            <span className="font-mono text-[12px] text-ink-400 tabular">{r.t}</span>
          </li>
        ))}
      </ol>
      <div className="grid grid-cols-3 divide-x divide-ink-100 border-t border-ink-100 bg-ink-50 text-center dark:divide-ink-800 dark:border-ink-800 dark:bg-ink-950/50">
        {[['10:06', 'joined'], ['54 min', 'time given'], ['0', 'answers lost']].map(([v, k]) => (
          <div key={k} className="px-3 py-3">
            <p className="font-display text-[15px] font-bold text-ink-900 dark:text-white">{v}</p>
            <p className="text-[11px] text-ink-500">{k}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
