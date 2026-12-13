import { useQuery } from '@tanstack/react-query';
import { getMyOrganisations } from '../../lib/organisations.api';

// Read-only profile of the school(s) the teacher belongs to. A school holds
// only a name for now; more details (address, board, logo…) will land here.
export default function SchoolPage() {
  const { data: schools = [], isLoading, error } = useQuery({
    queryKey: ['my-organisations'],
    queryFn: getMyOrganisations,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400">
        Failed to load school.
      </div>
    );
  }

  return (
    <div className="max-w-lg">
      <h1 className="mb-6 text-2xl font-bold text-slate-900 dark:text-white">School</h1>

      {schools.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-16 text-center dark:border-slate-700">
          <p className="text-sm text-slate-500 dark:text-slate-400">You are not a member of any school yet.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {schools.map((school) => (
            <div
              key={school.organisationId}
              className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-800/60"
            >
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
                  <svg className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1m-1 4h1m4-4h1m-1 4h1m-5 8v-4h2v4" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold text-slate-900 dark:text-white">{school.organisationName}</p>
                  <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                    SCHOOL
                  </span>
                </div>
              </div>

              <dl className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-700">
                <div className="flex justify-between gap-4">
                  <dt className="text-sm text-slate-500 dark:text-slate-400">School ID</dt>
                  <dd className="text-sm font-medium text-slate-800 dark:text-slate-100">@{school.organisationSlug}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-sm text-slate-500 dark:text-slate-400">Teacher usernames</dt>
                  <dd className="text-sm font-medium text-slate-800 dark:text-slate-100">name@{school.organisationSlug}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
