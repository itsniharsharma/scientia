import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { listBatches, createBatch } from '../../lib/batches.api';
import { getMyOrganisations } from '../../lib/organisations.api';
import { ROUTES } from '../../routes';

function CreateBatchModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [organisationId, setOrganisationId] = useState('');
  const [error, setError] = useState('');
  const qc = useQueryClient();

  const { data: organisations = [], isLoading: loadingOrgs } = useQuery({
    queryKey: ['my-organisations'],
    queryFn: getMyOrganisations,
  });

  const mutation = useMutation({
    mutationFn: () => createBatch(name.trim(), organisationId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['batches'] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) { setError('Batch name is required'); return; }
    if (!organisationId) { setError('Select a school'); return; }
    mutation.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 dark:bg-black/60">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl dark:bg-ink-800">
        <h2 className="mb-4 text-lg font-bold text-ink-900 dark:text-white">Create Batch</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink-700 dark:text-ink-200">Batch Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. JEE 2026 Dropper"
              autoFocus
              className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm text-ink-900 placeholder-ink-400 outline-none ring-brand-500 focus:ring-2 focus:border-transparent dark:border-ink-700 dark:bg-ink-900 dark:text-white dark:placeholder-ink-500"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink-700 dark:text-ink-200">School</label>
            <select
              value={organisationId}
              onChange={(e) => setOrganisationId(e.target.value)}
              disabled={loadingOrgs}
              className="w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm text-ink-900 outline-none ring-brand-500 focus:ring-2 focus:border-transparent dark:border-ink-700 dark:bg-ink-900 dark:text-white"
            >
              <option value="">
                {loadingOrgs ? 'Loading schools…' : 'Select school'}
              </option>
              {organisations.map((org) => (
                <option key={org.organisationId} value={org.organisationId}>
                  {org.organisationName}
                </option>
              ))}
            </select>
            {!loadingOrgs && organisations.length === 0 && (
              <p className="mt-1.5 text-xs text-ink-400 dark:text-ink-500">
                You are not a member of any school yet.
              </p>
            )}
            {error && <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>}
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="btn btn-primary"
            >
              {mutation.isPending ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function BatchesPage() {
  const navigate = useNavigate();
  const [showModal, setShowModal] = useState(false);

  const { data: batches = [], isLoading, error } = useQuery({
    queryKey: ['batches'],
    queryFn: listBatches,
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
      <div className="notice notice-error">
        Failed to load batches.
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="page-title">Batches</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Organize students into groups and assign tests.</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 transition-colors dark:bg-brand-600 dark:hover:bg-brand-700"
        >
          + Create Batch
        </button>
      </div>

      {batches.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-200 py-20 text-center dark:border-ink-700 bg-white dark:bg-ink-900/40">
          <svg className="mb-4 h-10 w-10 text-ink-300 dark:text-ink-600" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <p className="text-base font-semibold text-ink-600 dark:text-ink-300">No batches yet</p>
          <p className="mt-1 text-sm text-ink-400 dark:text-ink-500">Create a batch to start managing students and tests.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {batches.map((batch) => (
            <button
              key={batch.id}
              onClick={() => navigate(ROUTES.TEACHER_BATCH(batch.id))}
              className="group rounded-2xl border border-ink-100 bg-white p-5 text-left shadow-sm transition hover:border-brand-200 hover:shadow-md dark:border-ink-800 dark:bg-ink-800/60 dark:hover:border-brand-800"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-950/40">
                <svg className="h-5 w-5 text-brand-700 dark:text-brand-400" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <h3 className="font-semibold text-ink-900 group-hover:text-brand-700 dark:text-white dark:group-hover:text-brand-400">{batch.name}</h3>
              <div className="mt-2 flex items-center gap-4 text-xs text-ink-500 dark:text-ink-400">
                <span>{batch.studentCount} student{batch.studentCount !== 1 ? 's' : ''}</span>
                <span>{batch.testCount} test{batch.testCount !== 1 ? 's' : ''}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {showModal && <CreateBatchModal onClose={() => setShowModal(false)} />}
    </div>
  );
}
