import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMyOrganisations,
  listOrganisationStudents,
  assignStudentToOrganisation,
} from '../../lib/organisations.api';

function AssignStudentRow({ organisationId }: { organisationId: string }) {
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const qc = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => assignStudentToOrganisation(organisationId, username.trim()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['organisation-students', organisationId] });
      setUsername('');
      setError('');
    },
    onError: (err: Error) => setError(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim()) { setError('Enter a username'); return; }
    mutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-start gap-2">
      <div className="flex-1">
        <input
          value={username}
          onChange={(e) => { setUsername(e.target.value); setError(''); }}
          placeholder="Student username"
          className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm text-ink-900 placeholder-ink-400 outline-none ring-brand-500 focus:ring-2 focus:border-transparent dark:border-ink-700 dark:bg-ink-900 dark:text-white dark:placeholder-ink-500"
        />
        {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
      <button
        type="submit"
        disabled={mutation.isPending}
        className="btn btn-primary"
      >
        {mutation.isPending ? '…' : 'Assign'}
      </button>
    </form>
  );
}

export default function OrganisationPage() {
  const [selectedOrgId, setSelectedOrgId] = useState('');

  const { data: organisations = [], isLoading: loadingOrgs } = useQuery({
    queryKey: ['my-organisations'],
    queryFn: getMyOrganisations,
  });

  const activeOrgId = selectedOrgId || organisations[0]?.organisationId || '';

  const { data: students = [], isLoading: loadingStudents } = useQuery({
    queryKey: ['organisation-students', activeOrgId],
    queryFn: () => listOrganisationStudents(activeOrgId),
    enabled: !!activeOrgId,
  });

  if (loadingOrgs) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="page-title">Students</h1>
        <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
          Assign existing students to a school you belong to.
        </p>
      </div>

      {organisations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-ink-200 py-16 text-center dark:border-ink-700 bg-white dark:bg-ink-900/40">
          <p className="text-sm text-ink-500 dark:text-ink-400">You are not a member of any school yet.</p>
        </div>
      ) : (
        <div className="card p-6">
          <div className="mb-4">
            <label className="mb-1.5 block text-sm font-medium text-ink-700 dark:text-ink-200">School</label>
            <select
              value={activeOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className="w-full max-w-xs rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm text-ink-900 outline-none ring-brand-500 focus:ring-2 focus:border-transparent dark:border-ink-700 dark:bg-ink-900 dark:text-white"
            >
              {organisations.map((org) => (
                <option key={org.organisationId} value={org.organisationId}>
                  {org.organisationName}
                </option>
              ))}
            </select>
          </div>

          <h2 className="section-title mb-1">Assign Student</h2>
          <p className="mb-3 text-xs text-ink-400 dark:text-ink-500">
            Add an existing student to this school by their username.
          </p>
          <AssignStudentRow organisationId={activeOrgId} />

          <h3 className="mt-6 mb-2 text-sm font-semibold text-ink-700 dark:text-ink-200">
            Students in this school
          </h3>
          {loadingStudents ? (
            <div className="py-6 text-center text-sm text-ink-400 dark:text-ink-500">Loading…</div>
          ) : students.length === 0 ? (
            <p className="py-4 text-center text-sm text-ink-400 dark:text-ink-500">No students assigned yet.</p>
          ) : (
            <div className="divide-y divide-ink-100 dark:divide-ink-700">
              {students.map((s) => (
                <div key={s.studentId} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-sm font-medium text-ink-800 dark:text-ink-100">{s.username}</p>
                    <p className="text-xs text-ink-400 dark:text-ink-500">{s.fullName}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
