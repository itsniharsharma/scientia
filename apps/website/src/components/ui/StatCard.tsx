import type { ReactNode } from 'react';

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'green' | 'red' | 'amber';
}) {
  const color = {
    default: 'text-ink-900 dark:text-white',
    green: 'text-brand-700 dark:text-brand-400',
    red: 'text-red-600 dark:text-red-400',
    amber: 'text-saffron-600 dark:text-saffron-400',
  }[tone];
  return (
    <div className="card min-w-0 px-3.5 py-3 sm:px-5 sm:py-4">
      <p className="truncate text-xs font-medium text-ink-500 sm:text-[13px] dark:text-ink-400">{label}</p>
      <p className={`mt-1.5 font-display text-[22px] font-bold sm:text-[26px] leading-none tracking-tight tabular ${color}`}>{value}</p>
      {hint && <p className="mt-2 text-xs text-ink-500 dark:text-ink-400">{hint}</p>}
    </div>
  );
}
