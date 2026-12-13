import type { ReactNode } from 'react';
import type { InstituteDirectoryEntryDto } from '../types/organisation';

// One institute in the directory. Used by the public Institutes page and the
// student's Join Community page (which passes a Join/Joined control as `action`).
// Institutes have no logo yet, so the avatar shows their initials.

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function InstituteCard({
  institute,
  action,
  highlighted = false,
}: {
  institute: InstituteDirectoryEntryDto;
  action?: ReactNode;
  highlighted?: boolean;
}) {
  const since = new Date(institute.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

  return (
    <div
      className={[
        'flex flex-col rounded-2xl border bg-white p-5 shadow-sm transition-colors dark:bg-slate-800/60',
        highlighted
          ? 'border-brand-300 ring-1 ring-brand-200 dark:border-brand-700 dark:ring-brand-900'
          : 'border-slate-100 dark:border-slate-800',
      ].join(' ')}
    >
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-base font-bold text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
          {initials(institute.name)}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-white">{institute.name}</h3>
          <p className="text-sm font-medium text-brand-700 dark:text-brand-400">@{institute.slug}</p>
        </div>
      </div>

      <dl className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <div>
          <dt className="sr-only">Teachers</dt>
          <dd>{plural(institute.teacherCount, 'teacher')}</dd>
        </div>
        <div>
          <dt className="sr-only">Students</dt>
          <dd>{plural(institute.studentCount, 'student')}</dd>
        </div>
        <div>
          <dt className="sr-only">On Schoolhunt since</dt>
          <dd>Since {since}</dd>
        </div>
      </dl>

      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
