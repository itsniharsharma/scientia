import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listCommunityInstitutes, joinInstitute, leaveInstitute } from '../../lib/student.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { InstituteCard } from '../../components/InstituteCard';
import { Icon } from '../../components/ui/Icon';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';
import type { CommunityInstituteDto } from '../../types/organisation';

// Everything on the student side that depends on which institutes they are in.
// These are dropped, not just marked stale: a stale cache would still show a
// left institute's batches and tests until the refetch landed.
const ENROLMENT_DEPENDENT_QUERIES = [
  ['my-student-organisations'],
  ['student-dashboard'],
  ['student-batches'],
  ['student-batch'],
  ['student-tests'],
  ['student-attempts'],
];

export default function CommunityPage() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const { data: institutes = [], isLoading, isError } = useQuery({
    queryKey: ['student-institutes'],
    queryFn: listCommunityInstitutes,
  });

  const toggle = useMutation({
    mutationFn: async (inst: CommunityInstituteDto): Promise<void> => {
      if (inst.joined) await leaveInstitute(inst.id);
      else await joinInstitute(inst.id);
    },
    onMutate: () => setError(null),
    onError: (err) => setError(getApiErrorMessage(err, 'Something went wrong. Please try again.')),
    onSettled: () => {
      ENROLMENT_DEPENDENT_QUERIES.forEach((queryKey) => qc.removeQueries({ queryKey }));
      return qc.invalidateQueries({ queryKey: ['student-institutes'] });
    },
  });

  const joinedCount = institutes.filter((i) => i.joined).length;

  return (
    <div>
      <PageHeader
        title="Institutes"
        subtitle={
          <>
            Join the institutes you study with to see their tests.
            {joinedCount > 0 && ` You’re in ${joinedCount}.`}
          </>
        }
      />

      {error && (
        <div className="notice notice-error mb-5">
          {error}
        </div>
      )}

      {isLoading ? (
        <LoadingState label="Loading institutes" />
      ) : isError ? (
        <div className="notice notice-error">
          Failed to load institutes.
        </div>
      ) : institutes.length === 0 ? (
        <EmptyState icon="building" title="No institutes yet" body="When institutes register, you can join them here." />
      ) : (
        <div className="list-stack sm:grid sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {institutes.map((inst) => {
            const busy = toggle.isPending && toggle.variables?.id === inst.id;
            return (
              <InstituteCard
                key={inst.id}
                institute={inst}
                highlighted={inst.joined}
                action={
                  <button
                    type="button"
                    role="switch"
                    aria-checked={inst.joined}
                    aria-label={inst.joined ? `Leave ${inst.name}` : `Join ${inst.name}`}
                    disabled={busy}
                    onClick={() => toggle.mutate(inst)}
                    className={[
                      'group flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-semibold transition-colors disabled:opacity-60 sm:w-full sm:gap-2 sm:rounded-xl sm:px-4 sm:py-2.5 sm:text-sm',
                      inst.joined
                        ? 'border border-brand-200 bg-brand-50 text-brand-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-brand-900 dark:bg-brand-950/30 dark:text-brand-400 dark:hover:border-red-900 dark:hover:bg-red-950/30 dark:hover:text-red-400'
                        : 'bg-brand-700 text-white hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-700',
                    ].join(' ')}
                  >
                    {busy ? (
                      'Saving…'
                    ) : inst.joined ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 group-hover:hidden"><Icon name="check" size={15} /> Joined</span>
                        <span className="hidden group-hover:inline">Leave</span>
                      </>
                    ) : (
                      'Join'
                    )}
                  </button>
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
