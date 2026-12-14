import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { listBatches, createBatch } from '../../lib/batches.api';
import { getMyOrganisations } from '../../lib/organisations.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { ROUTES } from '../../routes';
import { PageHeader } from '../../components/ui/PageHeader';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A sheet from the bottom on phones, a centred dialog on larger screens. */
function CreateBatchDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [organisationId, setOrganisationId] = useState('');
  const [error, setError] = useState('');
  const qc = useQueryClient();

  const { data: organisations = [], isLoading: loadingOrgs } = useQuery({
    queryKey: ['my-organisations'],
    queryFn: getMyOrganisations,
  });

  // Most teachers belong to one school: choose it for them.
  useEffect(() => {
    if (!organisationId && organisations.length === 1) setOrganisationId(organisations[0].organisationId);
  }, [organisations, organisationId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const mutation = useMutation({
    mutationFn: () => createBatch(name.trim(), organisationId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['batches'] });
      onClose();
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Could not create the batch.')),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Give the batch a name');
    if (!organisationId) return setError('Choose a school');
    mutation.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-ink-950/50" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-batch-title"
        className="relative w-full rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-pop sm:max-w-sm sm:rounded-xl sm:p-6 dark:bg-ink-900"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink-200 sm:hidden dark:bg-ink-700" aria-hidden="true" />
        <h2 id="create-batch-title" className="font-display text-lg font-bold text-ink-900 dark:text-white">
          New batch
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="batch-name" className="label">Name</label>
            <input
              id="batch-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Class 12 · NEET 2027"
              autoFocus
              className="input mt-1.5"
            />
          </div>
          {organisations.length !== 1 && (
            <div>
              <label htmlFor="batch-school" className="label">School</label>
              <select
                id="batch-school"
                value={organisationId}
                onChange={(e) => setOrganisationId(e.target.value)}
                disabled={loadingOrgs}
                className="input mt-1.5"
              >
                <option value="">{loadingOrgs ? 'Loading schools…' : 'Choose a school'}</option>
                {organisations.map((org) => (
                  <option key={org.organisationId} value={org.organisationId}>
                    {org.organisationName}
                  </option>
                ))}
              </select>
              {!loadingOrgs && organisations.length === 0 && (
                <p className="field-hint">You’re not in a school yet.</p>
              )}
            </div>
          )}
          {error && <p className="field-error">{error}</p>}
          <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:justify-end">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending} className="btn btn-primary">
              {mutation.isPending ? 'Creating…' : 'Create batch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function BatchesPage() {
  const [creating, setCreating] = useState(false);

  const { data: batches = [], isLoading, error } = useQuery({
    queryKey: ['batches'],
    queryFn: listBatches,
  });

  const newBatch = (
    <button onClick={() => setCreating(true)} className="btn btn-primary">
      <Icon name="plus" size={16} /> New batch
    </button>
  );

  return (
    <div>
      <PageHeader title="Batches" subtitle="Group students and schedule tests for them." actions={newBatch} />

      {isLoading ? (
        <LoadingState label="Loading batches" />
      ) : error ? (
        <div className="notice notice-error">Couldn’t load batches. Please refresh.</div>
      ) : batches.length === 0 ? (
        <EmptyState icon="users" title="No batches yet" body="Create a batch, add students, then schedule tests for it." action={newBatch} />
      ) : (
        <div className="list-stack sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {batches.map((batch) => (
            <Link
              key={batch.id}
              to={ROUTES.TEACHER_BATCH(batch.id)}
              className="card card-hover group flex items-center gap-3.5 p-4 sm:block sm:p-5"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 sm:mb-4 sm:h-10 sm:w-10 dark:bg-brand-950/50 dark:text-brand-400">
                <Icon name="users" size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-display text-[15px] font-bold text-ink-900 sm:text-base dark:text-white">
                  {batch.name}
                </h3>
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
                  {plural(batch.studentCount, 'student')} · {plural(batch.testCount, 'test')}
                </p>
              </div>
              <Icon name="chevronRight" size={18} className="shrink-0 text-ink-300 sm:hidden dark:text-ink-600" />
            </Link>
          ))}
        </div>
      )}

      {creating && <CreateBatchDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
