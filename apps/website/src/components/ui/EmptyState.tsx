import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function EmptyState({
  icon = 'clipboard',
  title,
  body,
  action,
  compact = false,
}: {
  icon?: IconName;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-200 bg-white text-center dark:border-ink-700 dark:bg-ink-900/40',
        compact ? 'px-6 py-10' : 'px-6 py-16',
      ].join(' ')}
    >
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-ink-50 text-ink-500 dark:bg-ink-800 dark:text-ink-300">
        <Icon name={icon} size={20} />
      </div>
      <p className="font-display text-[15px] font-bold text-ink-900 dark:text-white">{title}</p>
      {body && <p className="mt-1.5 max-w-sm text-sm text-ink-500 dark:text-ink-400">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-20 text-sm text-ink-500 dark:text-ink-400" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600 dark:border-ink-700 dark:border-t-brand-400" />
      {label}
    </div>
  );
}

export function ErrorNotice({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="notice notice-error">
      {children}
    </div>
  );
}
