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
        'card flex flex-col p-4 transition-colors sm:p-5',
        highlighted ? 'sm:border-brand-300 sm:ring-1 sm:ring-brand-200 dark:sm:border-brand-700 dark:sm:ring-brand-900' : '',
      ].join(' ')}
    >
      <div className="flex items-center gap-3.5 sm:items-start sm:gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[15px] font-bold text-brand-700 sm:h-12 sm:w-12 sm:text-base dark:bg-brand-950/40 dark:text-brand-400">
          {initials(institute.name)}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-[15px] font-bold text-ink-900 sm:text-base dark:text-white">{institute.name}</h3>
          <p className="truncate text-[13px] sm:text-sm">
            <span className="font-medium text-brand-700 dark:text-brand-400">@{institute.slug}</span>
            <span className="text-ink-500 sm:hidden dark:text-ink-400"> · {plural(institute.studentCount, 'student')}</span>
          </p>
        </div>
        {action && <div className="shrink-0 sm:hidden">{action}</div>}
      </div>

      <dl className="mt-4 hidden flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500 sm:flex dark:text-ink-400">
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

      {action && <div className="mt-5 hidden sm:block">{action}</div>}
    </div>
  );
}
