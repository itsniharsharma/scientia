import type { InstituteRefDto } from '../types/organisation';

/**
 * "@mts / " in front of a batch or test name, so a student enrolled in several
 * institutes always sees where each item comes from. Renders nothing for
 * legacy items that predate institutes.
 */
export function InstitutePrefix({ institute }: { institute: InstituteRefDto | null | undefined }) {
  if (!institute) return null;
  return (
    <>
      <span title={institute.name} className="font-semibold text-brand-700 dark:text-brand-400">
        @{institute.slug}
      </span>
      <span className="mx-1.5 font-normal text-slate-300 dark:text-slate-600">/</span>
    </>
  );
}
